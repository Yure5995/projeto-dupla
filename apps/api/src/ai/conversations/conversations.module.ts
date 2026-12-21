import { Module } from "@nestjs/common";

import { readEnv } from "../../config/env";
import { AiToolsModule } from "../tools/ai-tools.module";
import { ConversationsController } from "./conversations.controller";
import { AI_SEND_LOCK_MS, ConversationsService, MAX_TOOL_ROUNDS } from "./conversations.service";
import { AI_MESSAGE_LIMIT, MessageLimitService } from "./message-limit.service";

/**
 * Conversa com o assistente (M5-04). Usa o `AiClient` (M5-02, global) e as ferramentas do `AiToolsModule`
 * (M5-03). Ferramenta nova (M5-07) entra pelo `AiToolsModule`, sem mexer aqui.
 */
@Module({
  imports: [AiToolsModule],
  controllers: [ConversationsController],
  providers: [
    { provide: AI_MESSAGE_LIMIT, useFactory: () => readEnv().AI_MESSAGES_PER_USER_PER_DAY },
    MessageLimitService,
    {
      // Todas as voltas com a IA no tempo máximo, mais uma folga para as ferramentas e o banco.
      provide: AI_SEND_LOCK_MS,
      useFactory: () => readEnv().AI_TIMEOUT_MS * MAX_TOOL_ROUNDS + 30_000,
    },
    ConversationsService,
  ],
})
export class ConversationsModule {}
