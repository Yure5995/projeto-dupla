import { maxFinancingMonths } from "@rumo/motor";
import { consortiumSchema } from "@rumo/tipos";
import { z } from "zod";

import { PARTNER_TEXTS as T } from "./partners.texts";

/** Pontos-base: 1% = 100, até 100%. */
const Rate = z.int().min(0).max(10_000);
/** Centavos. */
const Cents = z.int().min(0).max(999_999_999_999);

const termsBase = {
  assetKind: z.enum(["car", "motorcycle", "real_estate"]),
  validFrom: z.iso.date(),
  commissionRate: Rate,
};

export const ConsortiumTerms = z.strictObject({
  ...termsBase,
  maxMonths: consortiumSchema.shape.termMonths,
  adminFeeRate: Rate,
  reserveFundRate: Rate,
});

export const FinancingTerms = z.strictObject({
  ...termsBase,
  maxMonths: z.int().min(1).max(maxFinancingMonths),
  monthlyRate: Rate,
  upfrontFees: Cents,
  monthlyFees: Cents,
  iofRate: Rate,
});

const noRepeatedTerms = (terms: { assetKind: string; validFrom: string }[]) =>
  new Set(terms.map((t) => `${t.assetKind} ${t.validFrom}`)).size === terms.length;

export const partnerBase = {
  key: z
    .string()
    .max(40)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, T.invalidKey),
  name: z.string().trim().min(1).max(80),
  /** Quem recebe os encaminhamentos (M4-12). Nulo apaga; sem o campo, fica como está. */
  contactEmail: z.email().max(254).nullable().optional(),
  /** Falso tira o parceiro do comparador, sem apagar. */
  active: z.boolean().default(true),
};

/** Arquivo de carga dos parceiros (RF-PAR-04). `fictitious` é obrigatório, para ninguém esquecer. */
export const PartnersFile = z.strictObject({
  fictitious: z.boolean(),
  partners: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({
          ...partnerBase,
          kind: z.literal("consortium"),
          terms: z.array(ConsortiumTerms).min(1).refine(noRepeatedTerms, T.repeatedTerms),
        }),
        z.strictObject({
          ...partnerBase,
          kind: z.literal("financing"),
          terms: z.array(FinancingTerms).min(1).refine(noRepeatedTerms, T.repeatedTerms),
        }),
      ]),
    )
    .min(1)
    .refine((list) => new Set(list.map((p) => p.key)).size === list.length, T.repeatedKey),
});
export type PartnersFile = z.infer<typeof PartnersFile>;
