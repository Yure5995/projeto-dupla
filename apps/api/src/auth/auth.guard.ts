import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";

import { IS_PUBLIC } from "../common/public.decorator";
import { ACCESS_COOKIE, bearerToken, readCookie } from "./cookies";
import { type AuthContext, SessionsService } from "./sessions.service";

type AuthedRequest = Request & { auth?: AuthContext };

/** Toda rota exige login, menos as marcadas com `@Public()` (RNF-SEG-13). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    req.auth = await this.sessions.authenticate(bearerToken(req) ?? readCookie(req, ACCESS_COOKIE));
    return true;
  }
}

/** Quem está logado, nas rotas fechadas. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthContext =>
    context.switchToHttp().getRequest<AuthedRequest>().auth!,
);
