import { Injectable, Logger } from "@nestjs/common";
import { z } from "zod";

import type { AiMessage, AiToolCall, AiToolDefinition } from "../ai.types";
import { AI_TOOLS_TEXTS as T } from "./ai-tools.texts";

/**
 * Uma função que a IA pode pedir (M5-03). Quem roda é a API, sempre com o id da pessoa da sessão: a
 * ferramenta nunca recebe espaço, pessoa ou conta escolhidos pela IA (RNF-SEG-28).
 */
export interface AiTool<Args = unknown> {
  /** Letras minúsculas, números e `_`, como os provedores aceitam. */
  name: string;
  description: string;
  /** Validação dos argumentos. Vira o JSON Schema que a IA vê. Use `z.strictObject`. */
  args: z.ZodType<Args>;
  run(userId: string, args: Args): Promise<unknown>;
}

/** No máximo quantas funções a API roda por resposta da IA. O resto volta com erro. */
export const MAX_TOOL_CALLS = 8;

const NAME = /^[a-z][a-z0-9_]{0,63}$/;

/** Erro que volta para a IA no lugar do resultado. A IA explica à pessoa; nada disso é dado pessoal. */
export interface AiToolError {
  error: "invalid_arguments" | "unknown_tool" | "too_many_calls" | "unavailable";
  message: string;
  issues?: string[];
}

/**
 * Lista das ferramentas do assistente (M5-03). Cada área registra as suas na inicialização
 * (`onModuleInit`) e quem conversa (M5-04) só pede `definitions()` e `run()`. Ferramenta nova (ex.: o
 * "propor lançamento" do M5-07) entra só acrescentando um `register`, sem mexer nas outras.
 */
@Injectable()
export class AiToolbox {
  private readonly logger = new Logger(AiToolbox.name);
  private readonly tools = new Map<string, AiTool<never>>();

  register(...tools: AiTool<never>[]): void {
    for (const tool of tools) {
      if (!NAME.test(tool.name)) throw new Error(`Nome de ferramenta inválido: ${tool.name}`);
      if (this.tools.has(tool.name)) throw new Error(`Ferramenta repetida: ${tool.name}`);
      this.tools.set(tool.name, tool);
    }
  }

  /** O que vai em `AiRequest.tools`, na ordem em que as ferramentas foram registradas. */
  definitions(): AiToolDefinition[] {
    return [...this.tools.values()].map((tool) => {
      const parameters: Record<string, unknown> = { ...z.toJSONSchema(tool.args, { io: "input" }) };
      delete parameters.$schema;
      return { name: tool.name, description: tool.description, parameters };
    });
  }

  /**
   * Roda o que a IA pediu, uma função depois da outra, e devolve uma mensagem `tool` por pedido, na mesma
   * ordem, pronta para voltar ao `AiClient` (que filtra os dados pessoais de novo antes de enviar).
   * Nunca lança: argumento errado, ferramenta que não existe ou falha viram um erro para a IA.
   */
  async run(userId: string, calls: readonly AiToolCall[]): Promise<AiMessage[]> {
    const messages: AiMessage[] = [];
    for (const [index, call] of calls.entries()) {
      const result =
        index < MAX_TOOL_CALLS
          ? await this.runOne(userId, call)
          : failure("too_many_calls", T.tooManyCalls);
      messages.push({ role: "tool", toolCallId: call.id, result });
    }
    return messages;
  }

  private async runOne(userId: string, call: AiToolCall): Promise<unknown> {
    const tool = this.tools.get(call.name);
    if (!tool) return failure("unknown_tool", T.unknownTool);
    const parsed = (tool.args as z.ZodType<unknown>).safeParse(readArguments(call.arguments));
    if (!parsed.success) {
      return {
        ...failure("invalid_arguments", T.invalidArguments),
        // Só o caminho e a regra, nunca o valor que veio: a IA pode ter copiado texto da pessoa.
        issues: parsed.error.issues.map((issue) =>
          issue.path.length ? `${issue.path.join(".")}: ${issue.code}` : issue.code,
        ),
      };
    }
    try {
      return await (tool as AiTool<unknown>).run(userId, parsed.data);
    } catch (error) {
      // Sem os argumentos nem o resultado no log (RNF-SEG-39).
      this.logger.warn(
        { tool: tool.name, error: error instanceof Error ? error.name : "erro" },
        "Ferramenta da IA falhou.",
      );
      return failure("unavailable", T.toolFailed);
    }
  }
}

const failure = (error: AiToolError["error"], message: string): AiToolError => ({ error, message });

/** Alguns provedores mandam os argumentos como texto JSON; sem argumentos, objeto vazio. */
function readArguments(value: unknown): unknown {
  if (value === undefined || value === null || value === "") return {};
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}
