import { z } from "zod";
import { basisPointsSchema, moneyCentsSchema } from "./primitives.js";

// Premissas de um consórcio para o comparador (RF-CMP-01, 02, 06, 07).
const rateSchema = basisPointsSchema.refine(
  (rate) => rate >= 0 && rate <= 10_000,
  "A taxa vai de 0 a 10.000 pontos-base (0% a 100%).",
);
const nonNegativeCentsSchema = moneyCentsSchema.refine((amount) => amount >= 0, {
  message: "O valor não pode ser negativo.",
});

export const consortiumSchema = z.strictObject({
  // Valor da carta de crédito.
  creditAmount: moneyCentsSchema.refine((amount) => amount > 0, "A carta precisa de valor."),
  termMonths: z.number().int().min(1).max(240),
  // Taxa de administração do plano inteiro (não é ao mês).
  adminFeeRate: rateSchema,
  // Fundo de reserva do plano inteiro.
  reserveFundRate: rateSchema,
});

// O que fazer com o saldo depois do lance: parcela menor no mesmo prazo, ou mesma parcela por menos meses.
export const consortiumBidModeSchema = z.enum(["reduce_installment", "reduce_term"]);

export const consortiumBidSchema = z
  .strictObject({
    // Mês em que a pessoa é contemplada, depois de pagar a parcela desse mês.
    contemplationMonth: z.number().int().min(1),
    // Lance livre: dinheiro da própria pessoa.
    ownFunds: nonNegativeCentsSchema,
    // Lance embutido: sai da própria carta, que fica menor.
    embedded: nonNegativeCentsSchema,
    mode: consortiumBidModeSchema,
  })
  .refine((bid) => bid.ownFunds + bid.embedded > 0, {
    message: "O lance precisa de algum valor.",
    path: ["ownFunds"],
  });

export type Consortium = z.infer<typeof consortiumSchema>;
export type ConsortiumBidMode = z.infer<typeof consortiumBidModeSchema>;
export type ConsortiumBid = z.infer<typeof consortiumBidSchema>;
