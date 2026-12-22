import { z } from "zod";

import { Cpf } from "./cpf.js";

// Schemas da seção 6 do docs/CONTRATO-LOGIN.md, compartilhados entre a API e a web (RNF-API-07).
// Os limites de 32 caracteres nas versões seguem o que a API já valida em apps/api/src/auth/auth.schemas.ts.

export const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const OneTimeCode = z.string().regex(/^\d{6}$/, "O código tem 6 números");

export const RequestCodeBody = z.strictObject({ email: Email });
export const RequestCodeResponse = z.object({
  expiresInSeconds: z.number().int(),
  resendInSeconds: z.number().int(),
});

export const Consent = z.strictObject({
  termsVersion: z.string().min(1).max(32), // ex.: "2026-12-15"
  privacyVersion: z.string().min(1).max(32),
  isAdult: z.literal(true), // declaração de 18 anos (RF-CON-05)
});

export const VerifyCodeBody = z.strictObject({
  email: Email,
  code: OneTimeCode,
  rememberDevice: z.boolean(),
  consent: Consent.optional(),
  cpf: Cpf.optional(), // obrigatório só para criar a conta (M2-24)
});

export const User = z.object({
  id: z.uuid(),
  email: Email,
  createdAt: z.iso.datetime(), // ISO 8601 em UTC
});

export const VerifyCodeResponse = z.object({ user: User, isNewUser: z.boolean() });

export const Session = z.object({
  id: z.uuid(),
  device: z.string(), // ex.: "Chrome no Windows"
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  current: z.boolean(), // é este aparelho
});

export const AuthErrorCode = z.enum([
  "invalid_code",
  "code_expired",
  "too_many_attempts",
  "consent_required",
  "cpf_required",
  "signup_refused",
  "session_expired",
  "session_revoked",
  "unauthenticated",
  "too_many_requests",
  "email_not_sent",
  "validation_failed",
]);

export type ConsentInput = z.infer<typeof Consent>;
export type VerifyCodeInput = z.infer<typeof VerifyCodeBody>;
export type UserView = z.infer<typeof User>;
export type SessionView = z.infer<typeof Session>;
export type AuthErrorCodeValue = z.infer<typeof AuthErrorCode>;
