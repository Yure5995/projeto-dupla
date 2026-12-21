import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { ADMIN_TEXTS as T } from "./admin.texts";

export const AdminErrors = {
  adminOnly: () => new ApiError(HttpStatus.FORBIDDEN, "admin_only", T.adminOnly),
  secondFactorRequired: () =>
    new ApiError(HttpStatus.FORBIDDEN, "second_factor_required", T.secondFactorRequired),
  /** Errado, vencido e repetido dão a mesma resposta. */
  invalidCode: () => new ApiError(HttpStatus.BAD_REQUEST, "invalid_code", T.invalidCode),
  invalidSetupCode: () =>
    new ApiError(HttpStatus.BAD_REQUEST, "invalid_setup_code", T.invalidSetupCode),
  locked: (retryAfterSeconds: number) =>
    new ApiError(HttpStatus.TOO_MANY_REQUESTS, "too_many_attempts", T.locked, retryAfterSeconds),
  alreadySet: () => new ApiError(HttpStatus.CONFLICT, "second_factor_already_set", T.alreadySet),
  setupMissing: () =>
    new ApiError(HttpStatus.CONFLICT, "second_factor_setup_required", T.setupMissing),
};
