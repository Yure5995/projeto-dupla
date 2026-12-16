import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { EntryTagIds } from "../tags/tags.schemas";

/** Centavos, sempre positivos aqui: o tipo (gasto ou entrada) diz o sinal do movimento. */
const Amount = z.int().min(1, "O valor tem que ser maior que zero").max(999_999_999_999);
const Description = z.string().trim().min(1).max(140);
const Notes = z.string().trim().min(1).max(1000);

/** Registrar gasto ou entrada à mão (RF-LAN-01), pago ou a pagar com vencimento (RF-LAN-07). */
export const CreateEntryBody = z.strictObject({
  kind: z.enum(["income", "expense"]),
  amount: Amount,
  /** Data de competência (`AAAA-MM-DD`). */
  date: z.iso.date(),
  accountId: z.uuid(),
  categoryId: z.uuid().optional(),
  description: Description.optional(),
  /** Observação, guardada cifrada (RNF-SEG-02). */
  notes: Notes.optional(),
  /** Sem `paid`, o lançamento já está pago (recebido). */
  paid: z.boolean().optional(),
  dueOn: z.iso.date().optional(),
  /** Tags livres (RF-LAN-09), criadas antes em `/v1/tags`. */
  tagIds: EntryTagIds.optional(),
});

/** Editar (RF-LAN-02). `version` evita sobrescrever outro aparelho (RNF-DAD-09). `null` limpa o campo. */
export const UpdateEntryBody = z.strictObject({
  version: z.int().min(1),
  amount: Amount.optional(),
  date: z.iso.date().optional(),
  accountId: z.uuid().optional(),
  categoryId: z.uuid().nullable().optional(),
  description: Description.nullable().optional(),
  notes: Notes.nullable().optional(),
  paid: z.boolean().optional(),
  dueOn: z.iso.date().nullable().optional(),
  /** Troca todas as tags do lançamento; `[]` tira todas. */
  tagIds: EntryTagIds.optional(),
});

/** Lista paginada (RNF-API-08), do mais novo para o mais antigo. `trash=true` mostra a lixeira. */
export const ListEntriesQuery = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  accountId: z.uuid().optional(),
  /** Só os lançamentos com esta tag (RF-LAN-09). */
  tagId: z.uuid().optional(),
  trash: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
});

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
  movements: { accountId: string; amount: number }[];
  categoryId: string | null;
  /** Tags livres (RF-LAN-09), em ordem de id. */
  tagIds: string[];
  description: string | null;
  notes: string | null;
  paid: boolean;
  dueOn: string | null;
  deleted: boolean;
  version: number;
}
