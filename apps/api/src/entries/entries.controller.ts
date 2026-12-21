import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { ApiHeader, ApiProduces, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { todayInSaoPaulo } from "../common/civil-date";
import { IdempotencyService } from "../common/idempotency.service";
import type { IdempotentResult } from "../common/idempotency.service";
import {
  CreateEntryDto,
  EntryIdDto,
  ExportEntriesDto,
  ListEntriesDto,
  UpdateEntryDto,
} from "./entries.schemas";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { ENTRY_EXPORT_TEXTS } from "./entries.texts";
import { EntriesService } from "./entries.service";

export const idempotencyHeader = {
  name: "Idempotency-Key",
  required: false,
  description: "Mesma chave, mesma resposta por 24 h: clique duplo e nova tentativa não duplicam.",
};

@ApiTags("entries")
@Controller("entries")
export class EntriesController {
  constructor(
    private readonly entries: EntriesService,
    private readonly idempotency: IdempotencyService,
    private readonly audit: SecurityAuditService,
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() query: ListEntriesDto) {
    return this.entries.list(auth.userId, {
      from: query.from,
      to: query.to,
      accountId: query.accountId,
      tagId: query.tagId,
      recurrenceId: query.recurrenceId,
      trash: query.trash === "true",
      q: query.q,
      amountMin: query.amountMin,
      amountMax: query.amountMax,
      limit: query.limit ?? 50,
      cursor: query.cursor,
    });
  }

  /** CSV para abrir na planilha (RF-LAN-12). Vem antes de `:id` para "export" não ser lido como id. */
  @Get("export")
  @ApiProduces("text/csv")
  // Exportar lê o mês inteiro: limite mais apertado que o das outras rotas (RNF-SEG-42).
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async export(
    @CurrentAuth() auth: AuthContext,
    @Query() query: ExportEntriesDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const csv = await this.entries.exportCsv(auth.userId, query);
    await this.audit.record({
      kind: "data_exported",
      userId: auth.userId,
      details: { scope: "entries", format: "csv" },
    });
    const name = `${ENTRY_EXPORT_TEXTS.fileName}-${todayInSaoPaulo()}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.setHeader("Cache-Control", "no-store");
    return csv;
  }

  @Get(":id")
  get(@CurrentAuth() auth: AuthContext, @Param() params: EntryIdDto) {
    return this.entries.get(auth.userId, params.id);
  }

  @Post()
  @ApiHeader(idempotencyHeader)
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateEntryDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      { userId: auth.userId, key, method: "POST", path: "/v1/entries", body },
      201,
      (tx) => this.entries.createInTx(tx, spaceId, auth.userId, body),
    );
    if (!result.replayed) await this.entries.trackCreated(auth.userId, spaceId, result.body);
    return respond(res, result);
  }

  @Patch(":id")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: EntryIdDto,
    @Body() body: UpdateEntryDto,
  ) {
    return this.entries.update(auth.userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  async trash(@CurrentAuth() auth: AuthContext, @Param() params: EntryIdDto) {
    await this.entries.trash(auth.userId, params.id);
  }

  @Post(":id/restore")
  @ApiHeader(idempotencyHeader)
  async restore(
    @CurrentAuth() auth: AuthContext,
    @Param() params: EntryIdDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      {
        userId: auth.userId,
        key,
        method: "POST",
        path: `/v1/entries/${params.id}/restore`,
        body: {},
      },
      200,
      (tx) => this.entries.restoreInTx(tx, spaceId, auth.userId, params.id),
    );
    return respond(res, result);
  }
}

export function respond<T>(res: Response, result: IdempotentResult<T>): T {
  res.status(result.status);
  if (result.replayed) res.setHeader("Idempotent-Replayed", "true");
  return result.body;
}
