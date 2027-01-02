import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { ENTRY_TEXTS as T } from "./entries.texts";

const bad = (code: string, message: string) => new ApiError(HttpStatus.BAD_REQUEST, code, message);

export const EntryErrors = {
  invoiceMutation: () =>
    new ApiError(
      HttpStatus.CONFLICT,
      "invoice_mutation",
      "Este lançamento está vinculado a uma fatura com pagamento ou crédito.",
    ),
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  accountNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.accountNotFound),
  accountArchived: () => bad("account_archived", T.accountArchived),
  cardNeedsInvoice: () => bad("card_needs_invoice", T.cardNeedsInvoice),
  cardPurchaseNotEditable: () => bad("not_editable", T.cardPurchaseNotEditable),
  categoryNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.categoryNotFound),
  categoryKindMismatch: () => bad("category_kind_mismatch", T.categoryKindMismatch),
  categoryHidden: () => bad("category_hidden", T.categoryHidden),
  notEditable: () => bad("not_editable", T.notEditable),
  versionConflict: () => new ApiError(HttpStatus.CONFLICT, "version_conflict", T.versionConflict),
  invalidCursor: () => bad("invalid_cursor", T.invalidCursor),
  sameAccount: () => bad("same_account", T.sameAccount),
  transferNeedsCardArea: () => bad("card_needs_invoice", T.transferNeedsCardArea),
  adjustmentOnCard: () => bad("card_not_adjustable", T.adjustmentOnCard),
  nothingToAdjust: () => bad("nothing_to_adjust", T.nothingToAdjust),
  dateInFuture: () => bad("date_in_future", T.dateInFuture),
  splitMismatch: () => bad("split_mismatch", T.splitMismatch),
  splitNeedsLines: () => bad("split_needs_lines", T.splitNeedsLines),
  purchaseOnlyExpense: () => bad("purchase_only_expense", T.purchaseOnlyExpense),
  tooManyStores: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "too_many_stores", T.tooManyStores),
  exportTooLarge: () => bad("export_too_large", T.exportTooLarge),
};
