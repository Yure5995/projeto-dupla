import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from "@nestjs/common";
import type { Request } from "express";

import { ApiError } from "./api-error";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Contra CSRF (RNF-SEG-21): toda chamada que muda algo precisa do cabeçalho `X-Requested-With: rumo`.
 * Um site de fora não consegue mandar cabeçalho próprio sem o CORS deixar, e o CORS só deixa as nossas origens.
 * O aplicativo (`X-Client: mobile`) não usa cookies, então não corre esse risco.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (!UNSAFE.has(req.method)) return true;
    if (req.get("x-requested-with") === "rumo") return true;
    if (req.get("x-client") === "mobile" && !req.headers.cookie) return true;
    throw new ApiError(HttpStatus.FORBIDDEN, "forbidden", "Pedido recusado por segurança.");
  }
}
