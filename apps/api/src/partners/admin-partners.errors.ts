import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { ADMIN_PARTNERS_TEXTS as T } from "./admin-partners.texts";

export const AdminPartnerErrors = {
  partnerNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.partnerNotFound),
  keyTaken: () => new ApiError(HttpStatus.CONFLICT, "partner_key_taken", T.keyTaken),
  repeatedTerms: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "repeated_terms", T.repeatedTerms),
  termsKindMismatch: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "terms_kind_mismatch", T.termsKindMismatch),
  /** Taxa que já vale não muda: a nova entra com outra data. */
  pastTerms: () => new ApiError(HttpStatus.CONFLICT, "terms_already_valid", T.pastTerms),
  fictitiousInProduction: () =>
    new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "fictitious_in_production",
      T.fictitiousInProduction,
    ),
  realEmailInFictitious: () =>
    new ApiError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      "real_email_in_fictitious",
      T.realEmailInFictitious,
    ),
  leadNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.leadNotFound),
  leadNotSent: () => new ApiError(HttpStatus.CONFLICT, "lead_not_sent", T.leadNotSent),
  leadOtherOpen: () => new ApiError(HttpStatus.CONFLICT, "lead_other_open", T.leadOtherOpen),
};
