import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { MANUAL_STATUSES } from "./lead-status";
import { ConsortiumTerms, FinancingTerms, partnerBase } from "./partners.schemas";
import { ADMIN_PARTNERS_TEXTS as T } from "./admin-partners.texts";

// Rotas do painel para encaminhamentos e parceiros (M7-07, RF-ADM-03 e 04). Contrato: docs/PAINEL-ADMIN.md.

const LEAD_STATUSES = ["sending", "failed", ...MANUAL_STATUSES] as const;

export const ListAdminLeadsQuery = z.strictObject({
  status: z.enum(LEAD_STATUSES).optional(),
  partnerId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  /** O `nextCursor` da página anterior. */
  cursor: z.uuid().optional(),
});
export type ListAdminLeadsInput = z.infer<typeof ListAdminLeadsQuery>;
export class ListAdminLeadsDto extends createZodDto(ListAdminLeadsQuery) {}

export class ChangeLeadStatusDto extends createZodDto(
  z.strictObject({ status: z.enum(MANUAL_STATUSES) }),
) {}

export class AdminIdDto extends createZodDto(z.strictObject({ id: z.uuid() })) {}

/** Uma linha de taxas. O tipo (consórcio ou financiamento) tem que ser o do parceiro. */
export const AdminTerms = z.union([ConsortiumTerms, FinancingTerms]);
export type AdminTermsInput = z.infer<typeof AdminTerms>;

const newPartner = {
  key: partnerBase.key,
  name: partnerBase.name,
  contactEmail: partnerBase.contactEmail,
};

/** Parceiro novo, já com as taxas. Fictício é obrigatório, como no arquivo de carga. */
export const CreatePartnerBody = z.discriminatedUnion("kind", [
  z.strictObject({
    ...newPartner,
    kind: z.literal("consortium"),
    fictitious: z.boolean(),
    terms: z.array(ConsortiumTerms).min(1).max(30),
  }),
  z.strictObject({
    ...newPartner,
    kind: z.literal("financing"),
    fictitious: z.boolean(),
    terms: z.array(FinancingTerms).min(1).max(30),
  }),
]);
export type CreatePartnerInput = z.infer<typeof CreatePartnerBody>;

/** Muda nome, contato ou se aparece no comparador. Chave e tipo não mudam. */
export const UpdatePartnerBody = z
  .strictObject({
    name: partnerBase.name.optional(),
    contactEmail: z.email().max(254).nullable().optional(),
    active: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, T.emptyChange);
export type UpdatePartnerInput = z.infer<typeof UpdatePartnerBody>;
export class UpdatePartnerDto extends createZodDto(UpdatePartnerBody) {}
