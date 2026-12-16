import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { RULE_TEXTS as T } from "./category-rules.texts";

export const RuleErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  categoryNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.categoryNotFound),
  categoryHidden: () => new ApiError(HttpStatus.BAD_REQUEST, "category_hidden", T.categoryHidden),
  ruleExists: () => new ApiError(HttpStatus.CONFLICT, "rule_exists", T.ruleExists),
  tooMany: () => new ApiError(HttpStatus.BAD_REQUEST, "too_many_rules", T.tooMany),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
};
