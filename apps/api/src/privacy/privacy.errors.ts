import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { PRIVACY_TEXTS as T } from "./privacy.texts";

export const PrivacyErrors = {
  deletionAlreadyScheduled: () =>
    new ApiError(HttpStatus.CONFLICT, "deletion_scheduled", T.deletionAlreadyScheduled),
  deletionNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.deletionNotFound),
  noCodeRequested: () => new ApiError(HttpStatus.BAD_REQUEST, "invalid_code", T.noCodeRequested),
};
