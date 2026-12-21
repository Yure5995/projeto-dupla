import { recurrenceFrequencySchema } from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const Amount = z.int().min(1, "O valor tem que ser maior que zero").max(999_999_999_999);
const Description = z.string().trim().min(1).max(140);

/**
 * Conta recorrente (RF-LAN-06): o modelo do lançamento e a regra de repetição, no formato da regra do
 * Oman (M1-04). O dia de referência sai da primeira data ("todo dia 31").
 */
export const CreateRecurrenceBody = z.strictObject({
  kind: z.enum(["income", "expense"]),
  amount: Amount,
  accountId: z.uuid(),
  categoryId: z.uuid().optional(),
  description: Description.optional(),
  /** Assinatura é uma recorrência marcada (seção 2.2). */
  isSubscription: z.boolean().optional(),
  frequency: recurrenceFrequencySchema,
  /** A cada quantas semanas, meses ou anos. Sem valor, 1. */
  interval: z.int().min(1).max(120).optional(),
  startDate: z.iso.date(),
  endDate: z.iso.date().optional(),
  count: z.int().min(1).max(1200).optional(),
});

/**
 * "Esta e as próximas" (RNF-DAD-08): a partir de `from`, que tem que ser uma das datas da recorrência.
 * Para mudar "só esta", edite o lançamento em `PATCH /v1/entries/:id`.
 */
export const UpdateRecurrenceBody = z.strictObject({
  version: z.int().min(1),
  from: z.iso.date(),
  amount: Amount.optional(),
  accountId: z.uuid().optional(),
  categoryId: z.uuid().nullable().optional(),
  description: Description.nullable().optional(),
  isSubscription: z.boolean().optional(),
});

export const RecurrenceIdParam = z.strictObject({ id: z.uuid() });

/**
 * Marcar ou desmarcar como assinatura (M3-27). Muda só a marca da regra, sem dividir a recorrência nem
 * mexer nos lançamentos. Só vale para gasto.
 */
export const SubscriptionBody = z.strictObject({
  version: z.int().min(1),
  isSubscription: z.boolean(),
});

/**
 * Resposta a uma possível assinatura (M3-28): a chave que veio na lista. Mesmo formato do
 * `subscriptionKey` do motor (minúsculas sem acento, só letras, separadas por um espaço).
 */
export const SuggestionKeyBody = z.strictObject({
  key: z
    .string()
    .max(60)
    .regex(/^[a-z]+( [a-z]+)*$/),
});

export class CreateRecurrenceDto extends createZodDto(CreateRecurrenceBody) {}
export class UpdateRecurrenceDto extends createZodDto(UpdateRecurrenceBody) {}
export class RecurrenceIdDto extends createZodDto(RecurrenceIdParam) {}
export class SubscriptionDto extends createZodDto(SubscriptionBody) {}
export class SuggestionKeyDto extends createZodDto(SuggestionKeyBody) {}

export interface RecurrenceView {
  id: string;
  kind: "income" | "expense";
  amount: number;
  accountId: string;
  categoryId: string | null;
  description: string | null;
  isSubscription: boolean;
  frequency: "weekly" | "monthly" | "yearly";
  interval: number;
  startDate: string;
  endDate: string | null;
  count: number | null;
  /** Próxima data a partir de hoje, ou `null` se já acabou. */
  nextOccurrence: string | null;
  version: number;
}

/** Uma assinatura com o quanto custa nos próximos 12 meses (`yearlyAmount`) e por mês (`monthlyAmount`). */
export interface SubscriptionView extends RecurrenceView {
  yearlyAmount: number;
  monthlyAmount: number;
}

/** `GET /v1/recurrences/subscriptions` (M3-27, RF-ASS-01). Período: de `from` a `to`, os próximos 12 meses. */
export interface SubscriptionList {
  from: string;
  to: string;
  monthlyTotal: number;
  yearlyTotal: number;
  items: SubscriptionView[];
}

/**
 * Possível assinatura nos lançamentos importados (M3-28, RF-ASS-02), para perguntar "é uma assinatura?".
 * Valor, descrição, conta e categoria são os da cobrança mais recente.
 */
export interface SubscriptionSuggestion {
  key: string;
  description: string;
  amount: number;
  frequency: "monthly" | "yearly";
  accountId: string;
  categoryId: string | null;
  /** Quantas cobranças formam a sequência. */
  charges: number;
  lastDate: string;
  /** A próxima data esperada, de hoje em diante. "É assinatura" cria a conta recorrente a partir dela. */
  nextDate: string;
  /** Conta recorrente de gasto com a mesma descrição, ainda sem a marca: "é" só marca ela. */
  recurrenceId: string | null;
}
