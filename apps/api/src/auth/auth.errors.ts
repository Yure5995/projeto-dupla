import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { AUTH_TEXTS as T } from "./auth.texts";

const bad = (code: string, message: string) => new ApiError(HttpStatus.BAD_REQUEST, code, message);
const unauthorized = (code: string, message: string) =>
  new ApiError(HttpStatus.UNAUTHORIZED, code, message);

export const AuthErrors = {
  invalidCode: () => bad("invalid_code", T.invalidCode),
  codeExpired: () => bad("code_expired", T.codeExpired),
  tooManyAttempts: () => bad("too_many_attempts", T.tooManyAttempts),
  consentRequired: () => bad("consent_required", T.consentRequired),
  cpfRequired: () => bad("cpf_required", T.cpfRequired),
  signupRefused: () => bad("signup_refused", T.signupRefused),
  signupExpired: () => bad("signup_expired", T.signupExpired),
  tooManyRequests: (retryAfterSeconds: number) =>
    new ApiError(
      HttpStatus.TOO_MANY_REQUESTS,
      "too_many_requests",
      T.tooManyRequests,
      retryAfterSeconds,
    ),
  codeNotSent: () => new ApiError(HttpStatus.BAD_GATEWAY, "email_not_sent", T.codeNotSent),
  unauthenticated: () => unauthorized("unauthenticated", T.unauthenticated),
  sessionExpired: () => unauthorized("session_expired", T.sessionExpired),
  sessionRevoked: () => unauthorized("session_revoked", T.sessionRevoked),
  sessionNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.sessionNotFound),
  sameEmail: () => bad("same_email", T.sameEmail),
  emailChangePending: () =>
    new ApiError(HttpStatus.CONFLICT, "email_change_pending", T.emailChangePending),
  emailChangeNotFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.emailChangeNotFound),
};
