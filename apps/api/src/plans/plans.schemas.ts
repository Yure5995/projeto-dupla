import { maxFinancingMonths } from "@rumo/motor";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { MAX_SAVINGS_MONTHLY_RATE } from "./plans.assumptions";

/** Centavos. */
const Cents = z.int().min(0).max(999_999_999_999);

/**
 * Premissas que a pessoa pode trocar e recalcular na hora (RF-CMP-07). Tudo opcional: sem nada, o
 * comparador usa o que está guardado como entrada, o prazo máximo de cada parceiro e nenhum lance.
 */
export const CompareBody = z.strictObject({
  /** Entrada do financiamento. Sem ela, entra tudo o que já está guardado para a meta. */
  downPayment: Cents.optional(),
  /** Prazo do consórcio e do financiamento, em meses. Limitado ao máximo de cada parceiro. */
  termMonths: z.int().min(1).max(maxFinancingMonths).optional(),
  /** Lance no consórcio. Com lance, aparecem os dois: com e sem. */
  bid: z
    .strictObject({
      contemplationMonth: z.int().min(1),
      ownFunds: Cents,
      embedded: Cents.default(0),
      mode: z.enum(["reduce_installment", "reduce_term"]).default("reduce_installment"),
    })
    .refine((bid) => bid.ownFunds + bid.embedded > 0, {
      message: "O lance precisa de algum valor.",
      path: ["ownFunds"],
    })
    .optional(),
  /** Rendimento ao mês de "juntar", em pontos-base. */
  savingsRate: z.int().min(0).max(MAX_SAVINGS_MONTHLY_RATE).optional(),
});

export type CompareInput = z.infer<typeof CompareBody>;

/**
 * Escolher um caminho (RF-CMP-08). A API refaz a conta com as mesmas premissas e guarda o que o motor
 * devolver: os números nunca vêm do aparelho.
 */
export const ChoosePlanBody = z.strictObject({
  path: z.enum(["savings", "consortium", "consortium_bid", "financing_price", "financing_sac"]),
  /** Parceiro da opção. Fica de fora (ou nulo) em "juntar". */
  partnerId: z.uuid().nullable().optional(),
  /** As mesmas premissas mandadas ao comparador. */
  inputs: CompareBody.default({}),
});

export type ChoosePlanInput = z.infer<typeof ChoosePlanBody>;

export class CompareDto extends createZodDto(CompareBody) {}
export class ChoosePlanDto extends createZodDto(ChoosePlanBody) {}
