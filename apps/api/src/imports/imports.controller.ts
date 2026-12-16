import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { ApiConsumes, ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { ConfirmImportDto, ImportIdDto, UploadFieldsDto } from "./imports.schemas";
import { ImportsService, MAX_STATEMENT_BYTES } from "./imports.service";
import type { UploadedStatement } from "./imports.service";

@ApiTags("imports")
@Controller("imports")
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  /**
   * Enviar o extrato (RF-LAN-03): formulário `multipart/form-data` com o campo `file` e os campos de
   * `UploadFields`. Fica só na memória, até 10 MB (RNF-SEG-23); o arquivo não é guardado, só as linhas.
   */
  @Post()
  @HttpCode(201)
  @ApiConsumes("multipart/form-data")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: MAX_STATEMENT_BYTES, files: 1, fields: 20, fieldSize: 1024, parts: 21 },
    }),
  )
  upload(
    @CurrentAuth() auth: AuthContext,
    @UploadedFile() file: UploadedStatement | undefined,
    @Body() body: UploadFieldsDto,
  ) {
    return this.imports.upload(auth.userId, file, body);
  }

  /** A prévia: linhas lidas, as que já entraram antes e as que ficaram de fora. */
  @Get(":id")
  get(@CurrentAuth() auth: AuthContext, @Param() params: ImportIdDto) {
    return this.imports.get(auth.userId, params.id);
  }

  /** Confirmar: cria os lançamentos das linhas novas (RF-LAN-05: repetidas não entram). */
  @Post(":id/confirm")
  @HttpCode(200)
  confirm(
    @CurrentAuth() auth: AuthContext,
    @Param() params: ImportIdDto,
    @Body() body: ConfirmImportDto,
  ) {
    return this.imports.confirm(auth.userId, params.id, body);
  }
}
