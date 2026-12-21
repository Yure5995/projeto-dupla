import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { NET_WORTH_TEXTS as T } from "./net-worth.texts";

export const NetWorthErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  nameTaken: () => new ApiError(HttpStatus.CONFLICT, "name_taken", T.nameTaken),
  valueDateInFuture: () =>
    new ApiError(HttpStatus.BAD_REQUEST, "value_date_in_future", T.valueDateInFuture),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
};
