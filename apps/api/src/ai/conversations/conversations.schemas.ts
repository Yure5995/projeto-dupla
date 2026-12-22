import { createZodDto } from "nestjs-zod";
import { z } from "zod";

/** Tamanho máximo de uma mensagem da pessoa. */
export const MAX_MESSAGE_LENGTH = 2_000;

export const ConversationIdParam = z.strictObject({ id: z.uuid() });

/** Mensagem nova da pessoa. Espaços nas pontas saem. */
export const SendMessageBody = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1, "Escreva uma mensagem")
    .max(MAX_MESSAGE_LENGTH, `Use até ${MAX_MESSAGE_LENGTH} letras`),
});

export class ConversationIdDto extends createZodDto(ConversationIdParam) {}
export class SendMessageDto extends createZodDto(SendMessageBody) {}

export interface ConversationSummary {
  id: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MessageView {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Ferramentas de onde vieram os números desta resposta (M5-06 mostra de onde veio cada número). */
  sources: string[];
  createdAt: string;
}

export interface ConversationView extends ConversationSummary {
  messages: MessageView[];
}

export interface SendMessageResult {
  userMessage: MessageView;
  assistantMessage: MessageView;
  /** Quantas mensagens a pessoa ainda pode mandar hoje. */
  messagesLeftToday: number;
}
