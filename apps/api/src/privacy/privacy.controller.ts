import { Body, Controller, Delete, Get, HttpCode, Post, Res } from "@nestjs/common";
import { ApiProduces, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { ROUTE_LIMITS } from "../common/throttle-limits";
import { ConfirmDeletionDto, ExportDto, IdentityPurposeDto } from "./privacy.schemas";
import { PrivacyService } from "./privacy.service";

// Direitos do titular (M7-11, RNF-SEG-07, 35, 36). Rotas fechadas: só com login e com o código novo
// que vai para o e-mail da conta.
@ApiTags("privacy")
@Controller("me")
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  /** Manda o código para confirmar a identidade (exportar ou apagar a conta). */
  @Post("identity-code")
  @HttpCode(202)
  @Throttle({ default: ROUTE_LIMITS.sendCode })
  requestCode(@CurrentAuth() auth: AuthContext, @Body() body: IdentityPurposeDto) {
    return this.privacy.requestCode(auth.userId, body.purpose);
  }

  /** Cópia de todos os dados, em JSON ou CSV, com o código do e-mail. */
  @Post("export")
  @HttpCode(200)
  @ApiProduces("application/json", "text/csv")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async exportData(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ExportDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const file = await this.privacy.exportData(auth.userId, body.code, body.format);
    res.setHeader(
      "Content-Type",
      body.format === "csv" ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
    );
    res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
    res.setHeader("Cache-Control", "no-store");
    return file.content;
  }

  /** Confirma a exclusão com o código: a conta é apagada 24 h depois. */
  @Post("deletion")
  @HttpCode(200)
  @Throttle({ default: ROUTE_LIMITS.verifyCode })
  confirmDeletion(@CurrentAuth() auth: AuthContext, @Body() body: ConfirmDeletionDto) {
    return this.privacy.confirmDeletion(auth.userId, body.code);
  }

  @Get("deletion")
  deletion(@CurrentAuth() auth: AuthContext) {
    return this.privacy.deletion(auth.userId);
  }

  @Delete("deletion")
  @HttpCode(204)
  cancelDeletion(@CurrentAuth() auth: AuthContext) {
    return this.privacy.cancelDeletion(auth.userId);
  }
}
