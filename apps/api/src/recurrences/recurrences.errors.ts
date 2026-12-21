import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { RECURRENCE_TEXTS as T } from "./recurrences.texts";

export const RecurrenceErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  notAnOccurrence: () =>
    new ApiError(HttpStatus.BAD_REQUEST, "not_an_occurrence", T.notAnOccurrence),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  notAnExpense: () => new ApiError(HttpStatus.BAD_REQUEST, "not_an_expense", T.notAnExpense),
  suggestionNotFound: () =>
    new ApiError(HttpStatus.NOT_FOUND, "suggestion_not_found", T.suggestionNotFound),
  invalidRule: () => new ApiError(HttpStatus.BAD_REQUEST, "invalid_rule", T.invalidRule),
};
