import type { CookieOptions, Response } from "express";

import type { Env } from "../config/env";

export const ADMIN_COOKIE = "rumo_admin";

/** Cookie do painel: separado do app, só vai para `/v1/admin` e some ao fechar o navegador. */
export class AdminCookie {
  private readonly options: CookieOptions;

  constructor(env: Env) {
    this.options = {
      httpOnly: true,
      // Em http://localhost o navegador não guarda cookie Secure.
      secure: env.NODE_ENV === "production",
      sameSite: "strict",
      path: `${env.AUTH_COOKIE_PATH_PREFIX}/v1/admin`,
    };
  }

  set(res: Response, token: string): void {
    res.cookie(ADMIN_COOKIE, token, this.options);
  }

  clear(res: Response): void {
    res.clearCookie(ADMIN_COOKIE, this.options);
  }
}
