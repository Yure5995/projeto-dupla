import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { OneTimeCode } from "../auth/auth.schemas";

export const IdentityPurposeBody = z.strictObject({
  purpose: z.enum(["data_export", "account_deletion"]),
});
export const ExportBody = z.strictObject({
  code: OneTimeCode,
  format: z.enum(["json", "csv"]).default("json"),
});
export const ConfirmDeletionBody = z.strictObject({ code: OneTimeCode });

export class IdentityPurposeDto extends createZodDto(IdentityPurposeBody) {}
export class ExportDto extends createZodDto(ExportBody) {}
export class ConfirmDeletionDto extends createZodDto(ConfirmDeletionBody) {}
