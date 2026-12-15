import { readEnv } from "../config/env";

/** Limites de envio de código em 24 h (RNF-SEG-17). */
export interface AuthLimits {
  perEmailPerDay: number;
  perIpPerDay: number;
  perDayTotal: number;
}

export const AUTH_LIMITS = Symbol("AUTH_LIMITS");

export function authLimitsFromEnv(): AuthLimits {
  const env = readEnv();
  return {
    perEmailPerDay: env.AUTH_CODES_PER_EMAIL_PER_DAY,
    perIpPerDay: env.AUTH_CODES_PER_IP_PER_DAY,
    perDayTotal: env.AUTH_CODES_PER_DAY_TOTAL,
  };
}
