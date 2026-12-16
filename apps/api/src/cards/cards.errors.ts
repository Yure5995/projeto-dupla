import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { CARD_TEXTS as T } from "./cards.texts";

export const CardErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  nameTaken: () => new ApiError(HttpStatus.CONFLICT, "name_taken", T.nameTaken),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  archived: () => new ApiError(HttpStatus.BAD_REQUEST, "account_archived", T.archived),
};
