import { Body, Controller, Headers, Post, Res } from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { ZodResponse } from "nestjs-zod";

import { ActivityService } from "../analytics/activity.service";
import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import { idempotencyHeader, respond } from "../entries/entries.controller";
import { EntriesService } from "../entries/entries.service";
import { CompleteDiagnosisDto, DiagnosisResultDto } from "./diagnosis.schemas";
import { DiagnosisService } from "./diagnosis.service";

@ApiTags("diagnosis")
@Controller("diagnosis")
export class DiagnosisController {
  constructor(
    private readonly diagnosis: DiagnosisService,
    private readonly entries: EntriesService,
    private readonly idempotency: IdempotencyService,
    private readonly activity: ActivityService,
  ) {}

  /** Conclui o diagnóstico: tudo numa transação só; com a mesma chave, não duplica. */
  @Post()
  @ApiHeader(idempotencyHeader)
  @ZodResponse({ status: 201, type: DiagnosisResultDto })
  async complete(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CompleteDiagnosisDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      { userId: auth.userId, key, method: "POST", path: "/v1/diagnosis", body },
      201,
      (tx) => this.diagnosis.completeInTx(tx, spaceId, auth.userId, body),
    );
    if (!result.replayed) {
      await this.diagnosis.trackCompleted(body);
      await this.activity.markFirst(auth.userId, "diagnosis");
    }
    return respond(res, result);
  }
}
