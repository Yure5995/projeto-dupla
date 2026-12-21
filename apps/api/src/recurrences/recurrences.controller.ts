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
  Res,
} from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import { idempotencyHeader, respond } from "../entries/entries.controller";
import { EntriesService } from "../entries/entries.service";
import {
  CreateRecurrenceDto,
  RecurrenceIdDto,
  SubscriptionDto,
  UpdateRecurrenceDto,
} from "./recurrences.schemas";
import { RecurrencesService } from "./recurrences.service";

@ApiTags("recurrences")
@Controller("recurrences")
export class RecurrencesController {
  constructor(
    private readonly recurrences: RecurrencesService,
    private readonly entries: EntriesService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.recurrences.list(auth.userId);
  }

  /** Assinaturas com o total por mês e por ano (M3-27, RF-ASS-01). */
  @Get("subscriptions")
  subscriptions(@CurrentAuth() auth: AuthContext) {
    return this.recurrences.subscriptions(auth.userId);
  }

  @Post()
  @ApiHeader(idempotencyHeader)
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateRecurrenceDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      { userId: auth.userId, key, method: "POST", path: "/v1/recurrences", body },
      201,
      (tx) => this.recurrences.createInTx(tx, spaceId, auth.userId, body),
    );
    return respond(res, result);
  }

  /** "Esta e as próximas" (RNF-DAD-08). */
  @Patch(":id")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: RecurrenceIdDto,
    @Body() body: UpdateRecurrenceDto,
  ) {
    return this.recurrences.updateFuture(auth.userId, params.id, body);
  }

  /** Marcar ou desmarcar como assinatura, sem dividir a recorrência (M3-27). */
  @Patch(":id/subscription")
  markSubscription(
    @CurrentAuth() auth: AuthContext,
    @Param() params: RecurrenceIdDto,
    @Body() body: SubscriptionDto,
  ) {
    return this.recurrences.markSubscription(auth.userId, params.id, body);
  }

  /** Parar a recorrência: os lançamentos futuros ainda não pagos nem mexidos saem. */
  @Delete(":id")
  @HttpCode(204)
  async stop(@CurrentAuth() auth: AuthContext, @Param() params: RecurrenceIdDto) {
    await this.recurrences.stop(auth.userId, params.id);
  }
}
