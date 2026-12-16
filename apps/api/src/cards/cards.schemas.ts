import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import type { EntryView } from "../entries/entries.schemas";
import { maxInstallments } from "./card-billing";

/** Limite em centavos, de zero a R$ 9.999.999.999,99 (o banco recusa negativo). */
const Limit = z.int().min(0).max(999_999_999_999);
const Name = z.string().trim().min(1, "Dê um nome para o cartão").max(80);
/** Dia 29, 30 ou 31 em mês mais curto vira o último dia do mês (regra do M1-01). */
const Day = z.int().min(1).max(31);

/** Cartão = conta do tipo `credit_card` com limite, fechamento e vencimento (RF-CAR-01). */
export const CreateCardBody = z.strictObject({
  name: Name,
  creditLimit: Limit,
  closingDay: Day,
  dueDay: Day,
});

/** Mudar nome, limite, dias, ou arquivar. `version` evita sobrescrever outro aparelho (RNF-DAD-09). */
export const UpdateCardBody = z.strictObject({
  version: z.int().min(1),
  name: Name.optional(),
  creditLimit: Limit.optional(),
  closingDay: Day.optional(),
  dueDay: Day.optional(),
  archived: z.boolean().optional(),
});

export const ListCardsQuery = z.strictObject({
  /** `true` traz também os arquivados. */
  includeArchived: z.enum(["true", "false"]).optional(),
});

export const CardIdParam = z.strictObject({ id: z.uuid() });

/**
 * Compra no cartão (RF-CAR-02, 03): o valor total da compra e em quantas vezes. Cada parcela vira um gasto
 * na fatura do mês dela, com o vencimento da fatura como data de caixa (RNF-DAD-06).
 */
export const CreatePurchaseBody = z
  .strictObject({
    /** Valor total em centavos. */
    amount: z.int().min(1, "O valor tem que ser maior que zero").max(999_999_999_999),
    /** Data da compra (`AAAA-MM-DD`): escolhe a fatura pelo dia do fechamento. */
    date: z.iso.date(),
    /** Sem `installments`, é à vista (1 parcela). */
    installments: z.int().min(1).max(maxInstallments).optional(),
    categoryId: z.uuid().optional(),
    description: z.string().trim().min(1).max(140).optional(),
    notes: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((body) => body.amount >= (body.installments ?? 1), {
    message: "O valor tem que dar pelo menos 1 centavo por parcela.",
    path: ["amount"],
  });

export class CreateCardDto extends createZodDto(CreateCardBody) {}
export class UpdateCardDto extends createZodDto(UpdateCardBody) {}
export class ListCardsDto extends createZodDto(ListCardsQuery) {}
export class CardIdDto extends createZodDto(CardIdParam) {}
export class CreatePurchaseDto extends createZodDto(CreatePurchaseBody) {}

/** Quantas faturas mostrar a partir da atual (RF-CAR-04): 1 a 12, sem = 3. */
export const ListInvoicesQuery = z.strictObject({
  count: z.coerce.number().int().min(1).max(12).optional(),
});
export class ListInvoicesDto extends createZodDto(ListInvoicesQuery) {}

const SettlementFields = {
  amount: z.int().min(1).max(999_999_999_999),
  date: z.iso.date(),
};
export const SettleInvoiceBody = z.discriminatedUnion("kind", [
  z.strictObject({ ...SettlementFields, kind: z.literal("payment"), fromAccountId: z.uuid() }),
  z.strictObject({
    ...SettlementFields,
    kind: z.literal("credit"),
    description: z.string().trim().min(1).max(140),
  }),
]);
export type InvoiceSettlement = z.infer<typeof SettleInvoiceBody>;
export class InvoiceParamDto extends createZodDto(
  z.strictObject({
    id: z.uuid(),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  }),
) {}

export interface CardView {
  /** O id da conta do cartão: é ele que a compra no cartão (M2-09) e a fatura usam. */
  id: string;
  name: string;
  /** Centavos. O limite disponível (limite − parcelas em aberto) é do M2-10. */
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  archived: boolean;
  version: number;
}

export interface PurchaseView {
  /** A compra parcelada que liga as parcelas. `null` na compra à vista, que é um lançamento só. */
  installmentPurchaseId: string | null;
  installments: {
    number: number;
    amount: number;
    /** Mês da fatura (AAAA-MM) e o vencimento dela, que é quando o dinheiro sai. */
    invoiceMonth: string;
    dueOn: string;
    /** O gasto da parcela: muda e apaga por `/v1/entries`. */
    entry: EntryView;
  }[];
}

export interface InvoiceItem {
  entryId: string;
  /** Data de competência do lançamento (na parcela, a da compra mais um mês por parcela). */
  date: string;
  description: string | null;
  /** Centavos: gasto positivo; estorno ou crédito, negativo. */
  amount: number;
  /** Na compra parcelada: "parcela 2 de 10". `null` na compra à vista. */
  installmentNumber: number | null;
  installmentCount: number | null;
}

export interface InvoicesView {
  cardId: string;
  creditLimit: number;
  /** O que está em aberto no cartão, parcelas futuras incluídas. */
  used: number;
  /** Limite − em aberto. Negativo quando passou do limite. */
  available: number;
  /** Fechadas sem pagar (com algo dentro), a atual e as próximas, do mês mais antigo ao mais novo. */
  invoices: {
    /** AAAA-MM: o mês em que a fatura fecha. */
    month: string;
    opensOn: string;
    closesOn: string;
    dueOn: string;
    status: "open" | "closed" | "overdue" | "paid";
    total: number;
    items: InvoiceItem[];
  }[];
}
