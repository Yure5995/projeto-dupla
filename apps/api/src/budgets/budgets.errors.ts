import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { BUDGET_TEXTS as T } from "./budgets.texts";

export const BudgetErrors = {
  categoryNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.categoryNotFound),
  notExpenseCategory: () =>
    new ApiError(HttpStatus.BAD_REQUEST, "invalid_category", T.notExpenseCategory),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  alreadyExists: () => new ApiError(HttpStatus.CONFLICT, "already_exists", T.alreadyExists),
  nothingToCopy: () => new ApiError(HttpStatus.NOT_FOUND, "nothing_to_copy", T.nothingToCopy),
};
