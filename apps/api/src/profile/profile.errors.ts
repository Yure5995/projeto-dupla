import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { PROFILE_TEXTS as T } from "./profile.texts";

export const ProfileErrors = {
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  cpfAlreadySet: () => new ApiError(HttpStatus.CONFLICT, "cpf_already_set", T.cpfAlreadySet),
  cpfRefused: () => new ApiError(HttpStatus.BAD_REQUEST, "cpf_refused", T.cpfRefused),
  tooManyCpfAttempts: (retryAfterSeconds: number) =>
    new ApiError(
      HttpStatus.TOO_MANY_REQUESTS,
      "too_many_requests",
      T.tooManyCpfAttempts,
      retryAfterSeconds,
    ),
};
