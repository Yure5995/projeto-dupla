import type { CookieOptions, Request, Response } from "express";

import type { Env } from "../config/env";

export const ACCESS_COOKIE = "rumo_access";
export const REFRESH_COOKIE = "rumo_refresh";
/** Passe para terminar o cadastro (M7-28). Não é sessão: não abre nenhuma conta. */
export const SIGNUP_COOKIE = "rumo_signup";

/** Lê um cookie do cabeçalho, sem biblioteca a mais. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export interface IssuedTokens {
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date;
  rememberDevice: boolean;
}

/** Cookies do docs/CONTRATO-LOGIN.md, seção 4 (RNF-SEG-21). */
export class AuthCookies {
  private readonly secure: boolean;
  private readonly refreshPath: string;

  constructor(env: Env) {
    // Em http://localhost o navegador não guarda cookie Secure.
    this.secure = env.NODE_ENV === "production";
    this.refreshPath = `${env.AUTH_COOKIE_PATH_PREFIX}/v1/auth`;
  }

  set(res: Response, tokens: IssuedTokens): void {
    // "Lembrar este aparelho": os dois cookies sobrevivem ao fechar o navegador. O de acesso também, para a web
    // receber `session_expired` (e renovar) em vez de `unauthenticated` (e voltar para a tela de e-mail).
    const maxAge = tokens.rememberDevice
      ? tokens.refreshExpiresAt.getTime() - Date.now()
      : undefined;
    res.cookie(ACCESS_COOKIE, tokens.accessToken, {
      ...this.base("/"),
      ...(maxAge ? { maxAge } : {}),
    });
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      ...this.base(this.refreshPath),
      ...(maxAge ? { maxAge } : {}),
    });
  }

  clear(res: Response): void {
    res.clearCookie(ACCESS_COOKIE, this.base("/"));
    res.clearCookie(REFRESH_COOKIE, this.base(this.refreshPath));
  }

  setSignupPass(res: Response, pass: string, expiresAt: Date): void {
    res.cookie(SIGNUP_COOKIE, pass, {
      ...this.base(this.refreshPath),
      maxAge: expiresAt.getTime() - Date.now(),
    });
  }

  clearSignupPass(res: Response): void {
    res.clearCookie(SIGNUP_COOKIE, this.base(this.refreshPath));
  }

  private base(path: string): CookieOptions {
    return { httpOnly: true, secure: this.secure, sameSite: "lax", path };
  }
}

/** O aplicativo e o WhatsApp mandam `X-Client: mobile` e recebem os tokens no corpo (RNF-API-06). */
export function isMobileClient(req: Request): boolean {
  return req.get("x-client") === "mobile";
}

export function bearerToken(req: Request): string | undefined {
  const header = req.get("authorization");
  return header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length).trim() || undefined
    : undefined;
}
