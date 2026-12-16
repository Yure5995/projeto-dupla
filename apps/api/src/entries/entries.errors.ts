import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { ENTRY_TEXTS as T } from "./entries.texts";

const bad = (code: string, message: string) => new ApiError(HttpStatus.BAD_REQUEST, code, message);

export const EntryErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  accountNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.accountNotFound),
  accountArchived: () => bad("account_archived", T.accountArchived),
  cardNeedsInvoice: () => bad("card_needs_invoice", T.cardNeedsInvoice),
  categoryNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.categoryNotFound),
  categoryKindMismatch: () => bad("category_kind_mismatch", T.categoryKindMismatch),
  categoryHidden: () => bad("category_hidden", T.categoryHidden),
  notEditable: () => bad("not_editable", T.notEditable),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  invalidCursor: () => bad("invalid_cursor", T.invalidCursor),
};
