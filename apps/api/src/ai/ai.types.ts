// Formato do pedido e da resposta da IA (M5-02), igual para qualquer provedor. Trocar de provedor
// (D-18) é escrever outra classe `AiProvider`; quem usa a IA (M5-03, M5-04, M5-07) só vê estes tipos.

/** Uma função que a IA pode pedir para chamar (M5-03). Os parâmetros vão em JSON Schema. */
export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** Pedido da IA para chamar uma função. Quem decide se chama é a API, nunca a IA (RNF-SEG-28). */
export interface AiToolCall {
  id: string;
  name: string;
  arguments: unknown;
}

export type AiMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls?: AiToolCall[] }
  | { role: "tool"; toolCallId: string; result: unknown };

export interface AiRequest {
  /** Instruções fixas do assistente (M5-04). Vêm do código, nunca da pessoa. */
  instructions: string;
  messages: AiMessage[];
  tools?: AiToolDefinition[];
  maxOutputTokens?: number;
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  /** Custo do pedido em milionésimos de real (R$ 1,00 = 1.000.000). */
  costMicros: bigint;
}

export interface AiReply {
  text: string;
  toolCalls: AiToolCall[];
  usage: AiUsage;
}
