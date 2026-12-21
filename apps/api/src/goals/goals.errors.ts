import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { GOAL_TEXTS as T } from "./goals.texts";

export const GoalErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  contributionNotFound: () =>
    new ApiError(HttpStatus.NOT_FOUND, "not_found", T.contributionNotFound),
  alreadyExists: () => new ApiError(HttpStatus.CONFLICT, "already_exists", T.alreadyExists),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  monthInPast: () => new ApiError(HttpStatus.BAD_REQUEST, "month_in_past", T.monthInPast),
  monthTooFar: () => new ApiError(HttpStatus.BAD_REQUEST, "month_too_far", T.monthTooFar),
  futureDate: () => new ApiError(HttpStatus.BAD_REQUEST, "future_date", T.futureDate),
  tooManyContributions: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "too_many_contributions", T.tooManyContributions),
};
