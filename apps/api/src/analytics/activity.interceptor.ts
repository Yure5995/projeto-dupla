import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from "@nestjs/common";
import type { Request } from "express";
import { concatMap, type Observable } from "rxjs";

import type { AuthContext } from "../auth/sessions.service";
import { ActivityService } from "./activity.service";

const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * "Ativo" na seção 8: abriu o app e fez pelo menos uma ação (lançar, editar, gerar um plano). Conta todo
 * pedido que muda algo e deu certo, feito com a sessão do app. Entrar, sair e o painel não contam.
 */
@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(private readonly activity: ActivityService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { auth?: AuthContext }>();
    const userId = req.auth?.userId;
    if (!userId || READ_ONLY.has(req.method) || req.path.startsWith("/v1/auth")) {
      return next.handle();
    }
    // Espera a marca antes de responder: vai ao banco no máximo uma vez por pessoa e dia, e nunca falha.
    return next.handle().pipe(
      concatMap(async (body: unknown) => {
        await this.activity.markActive(userId);
        return body;
      }),
    );
  }
}
