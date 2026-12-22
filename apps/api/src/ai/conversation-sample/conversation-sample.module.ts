import { Module } from "@nestjs/common";

import { ConversationSampleController } from "./conversation-sample.controller";
import { ConversationSampleService } from "./conversation-sample.service";

/** Amostra de conversas da IA no painel (M7-09). Só lê as tabelas da conversa (M5-04). */
@Module({
  controllers: [ConversationSampleController],
  providers: [ConversationSampleService],
})
export class ConversationSampleModule {}
