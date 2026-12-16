import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { CATEGORY_TEXTS as T } from "./categories.texts";

export const CategoryErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  nameTaken: () => new ApiError(HttpStatus.CONFLICT, "name_taken", T.nameTaken),
  invalidParent: () => new ApiError(HttpStatus.BAD_REQUEST, "invalid_parent", T.invalidParent),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
};
