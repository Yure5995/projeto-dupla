import { HttpStatus } from "@nestjs/common";

import { ApiError } from "../../common/api-error";
import { CONVERSATION_TEXTS as T } from "./conversations.texts";

export const ConversationErrors = {
  /** Também quando a conversa é de outra pessoa: não conta que ela existe. */
  notFound: () => new ApiError(HttpStatus.NOT_FOUND, "not_found", T.notFound),
  conversationFull: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "conversation_full", T.conversationFull),
  /** Outro envio na mesma conversa ainda está esperando a resposta da IA. */
  messageInProgress: () =>
    new ApiError(HttpStatus.CONFLICT, "message_in_progress", T.messageInProgress),
  tooManyConversations: () =>
    new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, "too_many_conversations", T.tooManyConversations),
  /** Limite de mensagens do dia (RNF-SEG-42). `Retry-After` diz quanto falta para a meia-noite. */
  dailyLimit: (retryAfterSeconds: number) =>
    new ApiError(
      HttpStatus.TOO_MANY_REQUESTS,
      "assistant_daily_limit",
      T.dailyLimit,
      retryAfterSeconds,
    ),
};
