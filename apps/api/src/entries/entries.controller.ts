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
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import type { IdempotentResult } from "../common/idempotency.service";
import { CreateEntryDto, EntryIdDto, ListEntriesDto, UpdateEntryDto } from "./entries.schemas";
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
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query() query: ListEntriesDto) {
    return this.entries.list(auth.userId, {
      from: query.from,
      to: query.to,
      accountId: query.accountId,
      tagId: query.tagId,
      trash: query.trash === "true",
      limit: query.limit ?? 50,
      cursor: query.cursor,
    });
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
