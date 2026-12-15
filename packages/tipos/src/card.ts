import { z } from "zod";

// Dias de fechamento e de vencimento de um cartão (RF-CAR-01). O motor calcula as faturas a partir deles.
// Dia 29, 30 ou 31 em mês mais curto vira o último dia do mês.
export const cardBillingSchema = z.strictObject({
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
});

export type CardBilling = z.infer<typeof cardBillingSchema>;
