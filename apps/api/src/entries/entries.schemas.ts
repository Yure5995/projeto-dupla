import { createZodDto } from "nestjs-zod";
import { z } from "zod";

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
});

/** Lista paginada (RNF-API-08), do mais novo para o mais antigo. `trash=true` mostra a lixeira. */
export const ListEntriesQuery = z.strictObject({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  accountId: z.uuid().optional(),
  trash: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().max(200).optional(),
});

export const EntryIdParam = z.strictObject({ id: z.uuid() });

export class CreateEntryDto extends createZodDto(CreateEntryBody) {}
export class UpdateEntryDto extends createZodDto(UpdateEntryBody) {}
export class ListEntriesDto extends createZodDto(ListEntriesQuery) {}
export class EntryIdDto extends createZodDto(EntryIdParam) {}

export type EntryKind = "opening" | "income" | "expense" | "transfer" | "adjustment";

export interface EntryView {
  id: string;
  kind: EntryKind;
  date: string;
  /** Valor positivo, em centavos. Para o detalhe com sinal e conta, veja `movements`. */
  amount: number;
  /** Conta do primeiro movimento (a única, fora a transferência). */
  accountId: string;
  movements: { accountId: string; amount: number }[];
  categoryId: string | null;
  description: string | null;
  notes: string | null;
  paid: boolean;
  dueOn: string | null;
  deleted: boolean;
  version: number;
}
