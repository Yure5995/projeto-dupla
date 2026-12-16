import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { TAG_TEXTS as T } from "./tags.texts";

export const TagErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  /** Tag que o lançamento pede e não é do espaço (ou não existe). */
  entryTagNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "tag_not_found", T.notFound),
  nameTaken: () => new ApiError(HttpStatus.CONFLICT, "name_taken", T.nameTaken),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  tooMany: () => new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "too_many_tags", T.tooMany),
};
