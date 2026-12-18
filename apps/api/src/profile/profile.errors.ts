import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { PROFILE_TEXTS as T } from "./profile.texts";

export const ProfileErrors = {
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
};
