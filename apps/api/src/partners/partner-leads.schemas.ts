import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/**
 * Pedido para falar com o parceiro do plano escolhido (RF-PAR-02). O aceite é explícito, e renda e dívidas
 * só vão quando a pessoa marca (RNF-SEG-33). Nenhum dado vem do aparelho: a API busca o que vai.
 */
export const CreatePartnerLeadBody = z.strictObject({
  /** O plano que a pessoa viu na tela. */
  planId: z.uuid(),
  accepted: z.literal(true),
  /** Versão do texto do aceite que a pessoa leu. */
  consentVersion: z.string().min(1).max(32),
  share: z
    .strictObject({ income: z.boolean().default(false), debts: z.boolean().default(false) })
    .default({ income: false, debts: false }),
});

export type CreatePartnerLeadInput = z.infer<typeof CreatePartnerLeadBody>;
export class CreatePartnerLeadDto extends createZodDto(CreatePartnerLeadBody) {}

export class PartnerLeadIdDto extends createZodDto(z.strictObject({ id: z.uuid() })) {}
