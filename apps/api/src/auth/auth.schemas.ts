import { createZodDto } from "nestjs-zod";
import { z } from "zod";

// Cópia da seção 6 do docs/CONTRATO-LOGIN.md. Vai para packages/tipos/src/auth.ts quando ele existir (M0-03).

export const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const OneTimeCode = z.string().regex(/^\d{6}$/, "O código tem 6 números");

export const RequestCodeBody = z.strictObject({ email: Email });

export const Consent = z.strictObject({
  termsVersion: z.string().min(1).max(32),
  privacyVersion: z.string().min(1).max(32),
  isAdult: z.literal(true),
});

export const VerifyCodeBody = z.strictObject({
  email: Email,
  code: OneTimeCode,
  rememberDevice: z.boolean(),
  consent: Consent.optional(),
});

export class RequestCodeDto extends createZodDto(RequestCodeBody) {}
export class VerifyCodeDto extends createZodDto(VerifyCodeBody) {}

export interface UserView {
  id: string;
  email: string;
  createdAt: string;
}
