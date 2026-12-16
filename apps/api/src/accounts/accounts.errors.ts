import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { ACCOUNT_TEXTS as T } from "./accounts.texts";

export const AccountErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  nameTaken: () => new ApiError(HttpStatus.CONFLICT, "name_taken", T.nameTaken),
  openingDateInFuture: () =>
    new ApiError(HttpStatus.BAD_REQUEST, "opening_date_in_future", T.openingDateInFuture),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
};
