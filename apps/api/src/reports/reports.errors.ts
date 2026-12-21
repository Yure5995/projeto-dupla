import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { REPORT_TEXTS as T } from "./reports.texts";

// Conta, cartão, categoria ou tag de outra pessoa contam como "não existe": nunca dizemos que o id é
// de alguém.
export const ReportErrors = {
  accountNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.accountNotFound),
  cardNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.cardNotFound),
  categoryNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.categoryNotFound),
  tagNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.tagNotFound),
};
