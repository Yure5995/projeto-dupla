import { Cpf } from "@rumo/tipos";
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
  /** Obrigatório só para criar a conta (M2-24); numa conta que já existe, é ignorado. */
  cpf: Cpf.optional(),
});

/** Termina o cadastro com o passe que o `verify` deu no lugar do código (M7-28). */
export const SignupBody = z.strictObject({
  email: Email,
  rememberDevice: z.boolean(),
  consent: Consent,
  cpf: Cpf,
  /** Só o aplicativo manda; na web o passe vem no cookie. */
  signupPass: z.string().min(1).max(256).optional(),
});

/** Só o aplicativo manda corpo no refresh e no logout; a web usa o cookie. */
export const RefreshBody = z.preprocess(
  // A web manda o POST sem corpo nenhum.
  (value) => value ?? {},
  z.strictObject({ refreshToken: z.string().min(1).max(256).optional() }),
);

export const SessionIdParam = z.strictObject({ id: z.uuid() });

export const EmailChangeBody = z.strictObject({ newEmail: Email });
export const ConfirmEmailChangeBody = z.strictObject({
  oldCode: OneTimeCode,
  newCode: OneTimeCode,
});

export class RequestCodeDto extends createZodDto(RequestCodeBody) {}
export class VerifyCodeDto extends createZodDto(VerifyCodeBody) {}
export class SignupDto extends createZodDto(SignupBody) {}

export interface UserView {
  id: string;
  email: string;
  createdAt: string;
}
export class RefreshDto extends createZodDto(RefreshBody) {}
export class SessionIdDto extends createZodDto(SessionIdParam) {}
export class EmailChangeDto extends createZodDto(EmailChangeBody) {}
export class ConfirmEmailChangeDto extends createZodDto(ConfirmEmailChangeBody) {}
