import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { PARTNER_LEAD_TEXTS as T } from "./partner-leads.texts";

const DAY_SECONDS = 24 * 60 * 60;

export const PartnerLeadErrors = {
  noPlan: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.noPlan),
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  planWithoutPartner: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "plan_without_partner", T.planWithoutPartner),
  /** O plano trocou depois que a pessoa abriu a tela: o aceite era para outro parceiro ou valor. */
  planChanged: () => new ApiError(HttpStatus.CONFLICT, "plan_changed", T.planChanged),
  consentTextChanged: () =>
    new ApiError(HttpStatus.CONFLICT, "consent_text_changed", T.consentTextChanged),
  /** Parceiro arquivado ou sem e-mail de contato. */
  partnerUnavailable: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "partner_unavailable", T.partnerUnavailable),
  nameRequired: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "name_required", T.nameRequired),
  incomeMissing: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "income_missing", T.incomeMissing),
  /** Já há pedido aberto com esse parceiro, com outros itens autorizados. */
  alreadyOpen: () => new ApiError(HttpStatus.CONFLICT, "lead_already_open", T.alreadyOpen),
  tooMany: () =>
    new ApiError(HttpStatus.TOO_MANY_REQUESTS, "too_many_requests", T.tooMany, DAY_SECONDS),
  /** O serviço de e-mail recusou ou não respondeu. O pedido fica como `failed` e aceita nova tentativa. */
  deliveryFailed: () =>
    new ApiError(HttpStatus.BAD_GATEWAY, "partner_delivery_failed", T.deliveryFailed),
};
