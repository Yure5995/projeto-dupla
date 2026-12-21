import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

import { ADMIN_COOKIE } from "../admin/admin-cookie";
import { type AdminContext, allowsBeforeSecondFactor, isAdminRoute } from "../admin/admin-route";
import { AdminSessionsService } from "../admin/admin-sessions.service";
import { AdminErrors } from "../admin/admin.errors";
import { IS_PUBLIC } from "../common/public.decorator";
import { ACCESS_COOKIE, bearerToken, readCookie } from "./cookies";
import { type AuthContext, SessionsService } from "./sessions.service";

type AuthedRequest = Request & { auth?: AuthContext; admin?: AdminContext };

/**
 * Toda rota exige login, menos as marcadas com `@Public()` (RNF-SEG-13).
 * Toda rota sob `/v1/admin` exige a sessão do painel, com o papel e o segundo fator conferidos no banco a cada
 * chamada (RNF-SEG-40). Vale pelo endereço da rota: ninguém precisa lembrar de marcar nada. A sessão do app
 * não abre o painel, e a do painel não abre o app.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly adminSessions: AdminSessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (isAdminRoute(context)) {
      const admin = await this.adminSessions.authenticate(readCookie(req, ADMIN_COOKIE));
      if (!admin.secondFactor && !allowsBeforeSecondFactor(context)) {
        throw AdminErrors.secondFactorRequired();
      }
      req.admin = admin;
      return true;
    }
    req.auth = await this.sessions.authenticate(bearerToken(req) ?? readCookie(req, ACCESS_COOKIE));
    return true;
  }
}

/** Quem está logado, nas rotas fechadas. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext =>
    context.switchToHttp().getRequest<AuthedRequest>().auth!,
);
