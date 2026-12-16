import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { BUDGET_TEXTS as T } from "./budgets.texts";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, T.invalidMonth);
/** Centavos. */
const Cents = z.int().max(999_999_999_999);

export const BudgetMonthParam = z.strictObject({ month: Month });

/**
 * Salvar o orçamento do mês (RF-ORC-03): a lista de limites troca a anterior inteira.
 * `version` vem do GET; sem orçamento salvo ainda, fica de fora (RNF-DAD-09).
 * Sem `reserve`, o valor guardado continua o que estava (zero no primeiro).
 */
export const SaveBudgetBody = z.strictObject({
  version: z.int().min(1).optional(),
  reserve: Cents.min(0).optional(),
  limits: z
    .array(z.strictObject({ categoryId: z.uuid(), amount: Cents.min(1, T.invalidLimit) }))
    .max(200)
    .refine((limits) => new Set(limits.map((l) => l.categoryId)).size === limits.length, {
      message: T.repeatedCategory,
    }),
});

export class BudgetMonthDto extends createZodDto(BudgetMonthParam) {}
export class SaveBudgetDto extends createZodDto(SaveBudgetBody) {}
