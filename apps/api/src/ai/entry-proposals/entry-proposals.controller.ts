import { Body, Controller, Headers, HttpStatus, Post, Res } from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";

import { CurrentAuth } from "../../auth/auth.guard";
import type { AuthContext } from "../../auth/sessions.service";
import { ApiError } from "../../common/api-error";
import { IdempotencyService } from "../../common/idempotency.service";
import { idempotencyHeader, respond } from "../../entries/entries.controller";
import { EntriesService } from "../../entries/entries.service";
import { ConfirmProposalDto } from "./entry-proposals.schemas";
import { ENTRY_PROPOSAL_TEXTS as T } from "./entry-proposals.texts";

/** Confirmar o gasto que a IA propôs (M5-07, RNF-SEG-28). Só a pessoa chama; a IA não tem como. */
@ApiTags("assistant")
@Controller("assistant/entry-proposals")
export class EntryProposalsController {
  constructor(
    private readonly entries: EntriesService,
    private readonly idempotency: IdempotencyService,
  ) {}

  /** Cria o lançamento com o que a pessoa conferiu. A chave é obrigatória: repetir não duplica. */
  @Post("confirm")
  @ApiHeader({ ...idempotencyHeader, required: true })
  async confirm(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ConfirmProposalDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!key) throw new ApiError(HttpStatus.BAD_REQUEST, "missing_idempotency_key", T.missingKey);
    const spaceId = await this.entries.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      {
        userId: auth.userId,
        key,
        method: "POST",
        path: "/v1/assistant/entry-proposals/confirm",
        body,
      },
      HttpStatus.CREATED,
      (tx) => this.entries.createInTx(tx, spaceId, auth.userId, { kind: "expense", ...body }),
    );
    if (!result.replayed) {
      await this.entries.trackCreated(auth.userId, spaceId, result.body, "assistant");
    }
    return respond(res, result);
  }
}
