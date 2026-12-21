import { Body, Controller, Get, HttpCode, Post, Req, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { readCookie } from "../auth/cookies";
import { Public } from "../common/public.decorator";
import { AdminAuthService } from "./admin-auth.service";
import { ADMIN_COOKIE, AdminCookie } from "./admin-cookie";
import { type AdminContext, BeforeSecondFactor, CurrentAdmin } from "./admin-route";
import { AdminSessionsService } from "./admin-sessions.service";
import { AdminLoginDto, SecondFactorDto, SetupSecondFactorDto } from "./admin.schemas";
import { RevealService } from "./reveal.service";

// Entrada do painel (docs/PAINEL-ADMIN.md). O código do e-mail é pedido no `POST /v1/auth/code`, como no app.
@ApiTags("admin")
@Controller("admin")
export class AdminController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly sessions: AdminSessionsService,
    private readonly cookie: AdminCookie,
    private readonly reveals: RevealService,
  ) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(@Body() body: AdminLoginDto, @Res({ passthrough: true }) res: Response) {
    const { token, nextStep } = await this.auth.login(body.email, body.code);
    this.cookie.set(res, token);
    return { nextStep };
  }

  /** A única resposta que leva o segredo: a tela de cadastro. */
  @BeforeSecondFactor()
  @Post("second-factor/setup")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  setup(@CurrentAdmin() admin: AdminContext, @Body() body: SetupSecondFactorDto) {
    return this.auth.setup(admin, body.setupCode);
  }

  @BeforeSecondFactor()
  @Post("second-factor/confirm")
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async confirm(
    @CurrentAdmin() admin: AdminContext,
    @Body() body: SecondFactorDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.cookie.set(res, await this.auth.confirmSetup(admin, body.code));
  }

  @BeforeSecondFactor()
  @Post("second-factor")
  @HttpCode(204)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async verify(
    @CurrentAdmin() admin: AdminContext,
    @Body() body: SecondFactorDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.cookie.set(res, await this.auth.verify(admin, body.code));
  }

  /** Sempre 204, mesmo sem sessão: sair nunca falha. */
  @Public()
  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.close(readCookie(req, ADMIN_COOKIE));
    this.cookie.clear(res);
  }

  @Get("me")
  async me(@CurrentAdmin() admin: AdminContext) {
    return {
      email: await this.auth.emailOf(admin.userId),
      sessionExpiresAt: admin.expiresAt.toISOString(),
    };
  }

  /** "Mostrar" o próprio e-mail. É POST porque cada chamada grava na auditoria. */
  @Post("me/email/reveal")
  @HttpCode(200)
  revealEmail(@CurrentAdmin() admin: AdminContext) {
    return this.reveals.reveal(admin, { userId: admin.userId, fields: ["email"] }, async () => ({
      email: await this.auth.emailOf(admin.userId),
    }));
  }
}
