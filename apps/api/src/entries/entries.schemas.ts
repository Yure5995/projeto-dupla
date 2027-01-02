import { EntryItems, EntryTagIds, StoreName } from "@rumo/tipos";
import type { EntryItemView, EntryStoreView } from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/** Centavos, sempre positivos aqui: o tipo (gasto ou entrada) diz o sinal do movimento. */
const Amount = z.int().min(1, "O valor tem que ser maior que zero").max(999_999_999_999);
const Description = z.string().trim().min(1).max(140);
const Notes = z.string().trim().min(1).max(1000);

/**
 * Divisão em categorias (RF-LAN-10): "R$ 80 de mercado e R$ 20 de limpeza". A soma tem que dar o valor do
 * lançamento (o serviço confere). Sem repetir categoria; até 20 linhas.
 */
const CategorySplit = z
  .array(z.strictObject({ categoryId: z.uuid(), amount: Amount }))
  .min(1, "Mande pelo menos uma categoria")
  .max(20, "Use até 20 categorias")
  .refine(
    (lines) => new Set(lines.map((l) => l.categoryId)).size === lines.length,
    "A mesma categoria apareceu duas vezes",
  );

const oneCategoryField = {
  message: "Mande `categoryId` ou `categories`, não os dois",
  path: ["categories"],
};

/** Registrar gasto ou entrada à mão (RF-LAN-01), pago ou a pagar com vencimento (RF-LAN-07). */
export const CreateEntryFields = z.strictObject({
  kind: z.enum(["income", "expense"]),
  amount: Amount,
  /** Data de competência (`AAAA-MM-DD`). */
  date: z.iso.date(),
  accountId: z.uuid(),
  categoryId: z.uuid().optional(),
  /** Divisão em várias categorias, no lugar de `categoryId`. */
  categories: CategorySplit.optional(),
  description: Description.optional(),
  /** Observação, guardada cifrada (RNF-SEG-02). */
  notes: Notes.optional(),
  /** Sem `paid`, o lançamento já está pago (recebido). */
  paid: z.boolean().optional(),
  dueOn: z.iso.date().optional(),
  /** Tags livres (RF-LAN-09), criadas antes em `/v1/tags`. */
  tagIds: EntryTagIds.optional(),
  /** Loja da compra, pelo nome (#441): usa a que já existe no espaço ou cria. Só em gasto. */
  storeName: StoreName.optional(),
  /** Itens da compra, na ordem. A soma não precisa dar `amount`. Só em gasto. */
  items: EntryItems.optional(),
});
export const CreateEntryBody = CreateEntryFields.refine(
  (body) => body.categoryId === undefined || body.categories === undefined,
  oneCategoryField,
);

/** Editar (RF-LAN-02). `version` evita sobrescrever outro aparelho (RNF-DAD-09). `null` limpa o campo. */
const UpdateEntryFields = z.strictObject({
  version: z.int().min(1),
  amount: Amount.optional(),
  date: z.iso.date().optional(),
  accountId: z.uuid().optional(),
  /** Uma categoria só (troca a divisão inteira); `null` tira a categoria. */
  categoryId: z.uuid().nullable().optional(),
  /** Troca a divisão inteira. Com o valor dividido, mudar `amount` pede a divisão nova junto. */
  categories: CategorySplit.optional(),
  description: Description.nullable().optional(),
  notes: Notes.nullable().optional(),
  paid: z.boolean().optional(),
  dueOn: z.iso.date().nullable().optional(),
  /** Troca todas as tags do lançamento; `[]` tira todas. */
  tagIds: EntryTagIds.optional(),
  /** Troca a loja da compra; `null` tira. */
  storeName: StoreName.nullable().optional(),
  /** Troca todos os itens da compra; `[]` tira todos. */
  items: EntryItems.optional(),
});
export const UpdateEntryBody = UpdateEntryFields.refine(
  (body) => body.categoryId === undefined || body.categories === undefined,
  oneCategoryField,
);

/** Valor da busca na query string, em centavos (vem como texto). */
const SearchAmount = z.coerce.number().int().min(1).max(999_999_999_999);

/** Lista paginada (RNF-API-08), do mais novo para o mais antigo. `trash=true` mostra a lixeira. */
const ListEntriesFields = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  accountId: z.uuid().optional(),
  /** Só os lançamentos com esta tag (RF-LAN-09). */
  tagId: z.uuid().optional(),
  /** Só os lançamentos gerados por esta conta recorrente (RF-LAN-06). */
  recurrenceId: z.uuid().optional(),
  trash: z.enum(["true", "false"]).optional(),
  /** Busca por texto (RF-BUS-01): na descrição ou no nome da categoria, sem diferença de maiúscula. */
  q: z.string().trim().min(1, "Digite o que quer buscar").max(100).optional(),
  /** Busca por valor (RF-BUS-01), em centavos: o valor do lançamento entre `amountMin` e `amountMax`. */
  amountMin: SearchAmount.optional(),
  amountMax: SearchAmount.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
});
export const ListEntriesQuery = ListEntriesFields.refine(
  (query) =>
    query.amountMin === undefined ||
    query.amountMax === undefined ||
    query.amountMin <= query.amountMax,
  { message: "O valor mínimo tem que ser menor ou igual ao máximo", path: ["amountMax"] },
);

/** Exportar em CSV (RF-LAN-12): o mesmo filtro da lista, sem página. Sem período, vai tudo. */
export const ExportEntriesQuery = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  accountId: z.uuid().optional(),
});

export const EntryIdParam = z.strictObject({ id: z.uuid() });

/** Transferência entre contas próprias (RF-CTA-03): não é gasto nem entrada, só muda o dinheiro de lugar. */
export const CreateTransferBody = z.strictObject({
  fromAccountId: z.uuid(),
  toAccountId: z.uuid(),
  amount: Amount,
  date: z.iso.date(),
  description: Description.optional(),
  notes: Notes.optional(),
});

export const UpdateTransferBody = z.strictObject({
  version: z.int().min(1),
  fromAccountId: z.uuid().optional(),
  toAccountId: z.uuid().optional(),
  amount: Amount.optional(),
  date: z.iso.date().optional(),
  description: Description.nullable().optional(),
  notes: Notes.nullable().optional(),
});

/**
 * Ajuste de saldo (RF-CTA-04): a pessoa diz quanto o banco mostra; o app grava a diferença como ajuste.
 * Sem data, vale hoje (horário de Brasília).
 */
export const CreateAdjustmentBody = z.strictObject({
  balance: z.int().min(-999_999_999_999).max(999_999_999_999),
  date: z.iso.date().optional(),
  notes: Notes.optional(),
});

export const AccountIdParam = z.strictObject({ id: z.uuid() });

export class CreateEntryDto extends createZodDto(CreateEntryBody) {}
export class UpdateEntryDto extends createZodDto(UpdateEntryBody) {}
export class ListEntriesDto extends createZodDto(ListEntriesQuery) {}
export class EntryIdDto extends createZodDto(EntryIdParam) {}
export class ExportEntriesDto extends createZodDto(ExportEntriesQuery) {}
export class CreateTransferDto extends createZodDto(CreateTransferBody) {}
export class UpdateTransferDto extends createZodDto(UpdateTransferBody) {}
export class CreateAdjustmentDto extends createZodDto(CreateAdjustmentBody) {}
export class AccountIdDto extends createZodDto(AccountIdParam) {}

export type EntryKind = "opening" | "income" | "expense" | "transfer" | "adjustment";

export interface EntryView {
  id: string;
  kind: EntryKind;
  date: string;
  /** Valor positivo, em centavos. Para o detalhe com sinal e conta, veja `movements`. */
  amount: number;
  /** Conta do primeiro movimento (a única, fora a transferência). Na transferência, a de origem. */
  accountId: string;
  /** Só na transferência: a conta de destino. */
  toAccountId: string | null;
  /**
   * Conta recorrente que gerou o lançamento. Editar o lançamento muda "só esta"; "esta e as próximas" vai
   * por `PATCH /v1/recurrences/:id`.
   */
  recurrenceId: string | null;
  /** Parcela de uma compra no cartão ("2 de 10"), como na fatura. `null` nos dois fora do parcelado. */
  installmentNumber: number | null;
  installmentCount: number | null;
  movements: { accountId: string; amount: number }[];
  /** A primeira linha da divisão (a única, quando não está dividido). */
  categoryId: string | null;
  /** Divisão em categorias com o valor de cada uma, que somam `amount` (RF-LAN-10). Vazia sem categoria. */
  categories: { categoryId: string; amount: number }[];
  /** Tags livres (RF-LAN-09), em ordem de id. */
  tagIds: string[];
  /** Loja da compra (#441). `null` quando a pessoa não anotou. */
  store: EntryStoreView | null;
  /** Itens da compra, na ordem em que foram escritos. A soma pode ser diferente de `amount`. */
  items: EntryItemView[];
  description: string | null;
  notes: string | null;
  paid: boolean;
  dueOn: string | null;
  deleted: boolean;
  version: number;
}
