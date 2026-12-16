import { Body, Controller, Delete, Get, HttpCode, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { CurrentAuth } from "./auth.guard";
import { ConfirmEmailChangeDto, EmailChangeDto } from "./auth.schemas";
import { EmailChangeService } from "./email-change.service";
import type { AuthContext } from "./sessions.service";

// Recuperar o acesso = trocar o e-mail (RF-CON-03, RNF-SEG-19). Rotas fechadas: só com login.
@ApiTags("auth")
@Controller("me/email-change")
export class EmailChangeController {
  constructor(private readonly changes: EmailChangeService) {}

  @Post()
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  request(@CurrentAuth() auth: AuthContext, @Body() body: EmailChangeDto) {
    return this.changes.request(auth.userId, body.newEmail);
  }

  @Post("confirm")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  confirm(@CurrentAuth() auth: AuthContext, @Body() body: ConfirmEmailChangeDto) {
    return this.changes.confirm(auth.userId, auth.sessionId, body.oldCode, body.newCode);
  }

  @Get()
  async current(@CurrentAuth() auth: AuthContext) {
    return { item: await this.changes.current(auth.userId) };
  }

  @Delete()
  @HttpCode(204)
  cancel(@CurrentAuth() auth: AuthContext) {
    return this.changes.cancel(auth.userId);
  }
}
