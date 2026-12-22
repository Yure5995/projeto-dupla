import { Body, Controller, Delete, Get, Header, HttpCode, Param, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { CurrentAuth } from "../../auth/auth.guard";
import type { AuthContext } from "../../auth/sessions.service";
import { ROUTE_LIMITS } from "../../common/throttle-limits";
import { ConversationIdDto, SendMessageDto } from "./conversations.schemas";
import { ConversationsService } from "./conversations.service";

/** Conversa com o assistente (M5-04). A tela é o M5-06; o gasto por mensagem, o M5-07. */
@ApiTags("assistant")
@Controller("assistant/conversations")
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  /** Conversas da pessoa, a mais recente primeiro. */
  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentAuth() auth: AuthContext) {
    return this.conversations.list(auth.userId);
  }

  @Post()
  @HttpCode(201)
  create(@CurrentAuth() auth: AuthContext) {
    return this.conversations.create(auth.userId);
  }

  /** `no-store`: a cópia para abrir sem internet (M7-19) não guarda conversa, senão apagar deixaria uma no aparelho. */
  @Get(":id")
  @Header("Cache-Control", "no-store")
  get(@CurrentAuth() auth: AuthContext, @Param() params: ConversationIdDto) {
    return this.conversations.get(auth.userId, params.id);
  }

  /** Manda uma mensagem e devolve a resposta do assistente. Rota cara: limite mais rígido (RNF-SEG-42). */
  @Post(":id/messages")
  @HttpCode(201)
  @Throttle({ default: ROUTE_LIMITS.ai })
  send(
    @CurrentAuth() auth: AuthContext,
    @Param() params: ConversationIdDto,
    @Body() body: SendMessageDto,
  ) {
    return this.conversations.send(auth.userId, params.id, body.text);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext, @Param() params: ConversationIdDto) {
    await this.conversations.remove(auth.userId, params.id);
  }
}
