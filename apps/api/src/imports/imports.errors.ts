import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import type { StatementError } from "./statement";
import { IMPORT_TEXTS as T, STATEMENT_ERROR_TEXTS } from "./imports.texts";

const bad = (code: string, message: string) => new ApiError(HttpStatus.BAD_REQUEST, code, message);
const conflict = (code: string, message: string) =>
  new ApiError(HttpStatus.CONFLICT, code, message);

export const ImportErrors = {
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  accountNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.accountNotFound),
  accountArchived: () => bad("account_archived", T.accountArchived),
  cardNotAllowed: () => bad("card_not_importable", T.cardNotAllowed),
  fileMissing: () => bad("file_missing", T.fileMissing),
  csvNeedsColumns: () => bad("csv_needs_columns", T.csvNeedsColumns),
  nothingToImport: () => bad("nothing_to_import", T.nothingToImport),
  /** O arquivo inteiro foi recusado pelo leitor (M3-15). */
  statement: (error: StatementError) => bad(`statement_${error}`, STATEMENT_ERROR_TEXTS[error]),
  alreadyConfirmed: () => conflict("import_confirmed", T.alreadyConfirmed),
  expired: () => conflict("import_expired", T.expired),
  versionConflict: () => conflict("version_conflict", T.versionConflict),
  alreadyImported: () => conflict("already_imported", T.alreadyImported),
};
