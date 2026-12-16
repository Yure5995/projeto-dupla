import { Body, Controller, Headers, Param, Patch, Post, Res } from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import { idempotencyHeader, respond } from "./entries.controller";
import {
  AccountIdDto,
  CreateAdjustmentDto,
  CreateTransferDto,
  EntryIdDto,
  UpdateTransferDto,
} from "./entries.schemas";
import { EntriesService } from "./entries.service";

/**
 * Transferência entre contas próprias (RF-CTA-03). Listar, apagar e restaurar vão por `/v1/entries`, como
 * qualquer lançamento.
 */
@ApiTags("entries")
@Controller("transfers")
export class TransfersController {
  constructor(
    private readonly entries: EntriesService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Post()
  @ApiHeader(idempotencyHeader)
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateTransferDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      { userId: auth.userId, key, method: "POST", path: "/v1/transfers", body },
      201,
      (tx) => this.entries.createTransferInTx(tx, spaceId, auth.userId, body),
    );
    return respond(res, result);
  }

  @Patch(":id")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: EntryIdDto,
    @Body() body: UpdateTransferDto,
  ) {
    return this.entries.updateTransfer(auth.userId, params.id, body);
  }
}

/** Ajuste de saldo de uma conta (RF-CTA-04). */
@ApiTags("accounts")
@Controller("accounts")
export class AdjustmentsController {
  constructor(
    private readonly entries: EntriesService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Post(":id/adjustments")
  @ApiHeader(idempotencyHeader)
  async create(
    @CurrentAuth() auth: AuthContext,
    @Param() params: AccountIdDto,
    @Body() body: CreateAdjustmentDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      {
        userId: auth.userId,
        key,
        method: "POST",
        path: `/v1/accounts/${params.id}/adjustments`,
        body,
      },
      201,
      (tx) => this.entries.createAdjustmentInTx(tx, spaceId, auth.userId, params.id, body),
    );
    return respond(res, result);
  }
}
