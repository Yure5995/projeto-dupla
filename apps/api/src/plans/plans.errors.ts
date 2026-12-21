import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { PLAN_TEXTS as T } from "./plans.texts";

export const PlanErrors = {
  noGoal: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.noGoal),
  /** A opção escolhida não sai do comparador com essas premissas (ou não chega ao bem). */
  optionUnavailable: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "option_unavailable", T.optionUnavailable),
  /** O motor recusou a premissa (ex.: lance depois da última parcela). A mensagem vem dele, em português. */
  invalidAssumptions: (message: string) =>
    new ApiError(HttpStatus.BAD_REQUEST, "invalid_assumptions", message || T.invalidAssumptions),
};
