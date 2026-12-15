import { Body, Controller, HttpCode, Post, Req } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";

import { RequestCodeDto, VerifyCodeDto } from "./auth.schemas";
import { AuthService } from "./auth.service";

// Rotas do docs/CONTRATO-LOGIN.md. Limites por IP mais rígidos que o geral (RNF-SEG-42).
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("code")
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestCode(@Body() body: RequestCodeDto, @Req() req: Request) {
    return this.auth.requestCode(body.email, req.ip ?? "unknown");
  }

  // Os cookies de sessão entram no M0-08; por enquanto responde só { user, isNewUser }.
  @Post("verify")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verify(@Body() body: VerifyCodeDto) {
    return this.auth.verifyCode(body);
  }
}
