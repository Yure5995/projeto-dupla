import { Inject, Injectable, Logger } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { AiBudgetService } from "./ai-budget.service";
import { AiErrors } from "./ai.errors";
import { AiProvider } from "./ai-provider";
import type { AiMessage, AiReply, AiRequest } from "./ai.types";
import { redactText, redactValue } from "./personal-data";

export interface AiClientOptions {
  /** Teto de gasto do dia, de todo mundo junto, em milionésimos de real. */
  dailyCapMicros: bigint;
  /** Teto de gasto do dia de cada pessoa, em milionésimos de real (M7-14, RNF-OPE-04). */
  userDailyCapMicros: bigint;
  /** Tempo máximo de um pedido. Depois disso, "assistente fora do ar". */
  timeoutMs: number;
}

export const AI_CLIENT_OPTIONS = Symbol("AI_CLIENT_OPTIONS");

/**
 * A única porta para a IA (M5-02, RNF-SEG-26). Quem usa (M5-03, M5-04, M5-07) chama `complete` com o id da
 * pessoa e não sabe qual é o provedor. Antes de enviar: tira nome, e-mail, telefone, CPF e número de conta
 * de tudo o que veio da pessoa, da IA ou das funções, e reserva o custo no teto do dia, o da pessoa e o de todo mundo (M7-14). Qualquer falha
 * (desligado, teto, provedor, demora) vira o mesmo "assistente fora do ar"; o motivo vai só para o log,
 * sem o texto da conversa (RNF-SEG-39).
 */
@Injectable()
export class AiClient {
  private readonly logger = new Logger(AiClient.name);

  constructor(
    private readonly provider: AiProvider,
    private readonly budget: AiBudgetService,
    private readonly prisma: PrismaService,
    @Inject(AI_CLIENT_OPTIONS) private readonly options: AiClientOptions,
  ) {}

  async complete(userId: string, request: AiRequest): Promise<AiReply> {
    const safe = await this.withoutPersonalData(userId, request);
    const reservation = await this.budget.reserve(userId, this.provider.maxCostMicros(safe), {
      dailyCapMicros: this.options.dailyCapMicros,
      userDailyCapMicros: this.options.userDailyCapMicros,
    });
    if (!reservation) {
      // Sem o id da pessoa no log: o custo de cada uma fica só na tabela (RNF-SEG-39).
      this.logger.warn(
        { provider: this.provider.name },
        "IA: teto de gasto do dia atingido (da pessoa ou de todo mundo).",
      );
      throw AiErrors.unavailable();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
    const started = Date.now();
    let reply: AiReply;
    try {
      reply = await this.provider.complete(safe, controller.signal);
    } catch (error) {
      // Sem saber se o provedor cobrou, conta a reserva inteira: o erro fica do lado do teto.
      await this.budget.settle(reservation, reservation.micros);
      this.logger.warn(
        {
          provider: this.provider.name,
          error: error instanceof Error ? error.name : "erro",
          timedOut: controller.signal.aborted,
          ms: Date.now() - started,
        },
        "IA não respondeu.",
      );
      throw AiErrors.unavailable();
    } finally {
      clearTimeout(timer);
    }

    // Fora do `try` da chamada: um erro aqui não conta o custo duas vezes.
    await this.budget.settle(reservation, reply.usage.costMicros);
    if (reply.usage.costMicros > reservation.micros) {
      // O dia pode ter passado do teto: a estimativa do provedor precisa subir.
      this.logger.warn(
        {
          provider: this.provider.name,
          costMicros: reply.usage.costMicros.toString(),
          reservedMicros: reservation.micros.toString(),
        },
        "IA custou mais que a estimativa.",
      );
    }
    this.logger.log(
      {
        provider: this.provider.name,
        inputTokens: reply.usage.inputTokens,
        outputTokens: reply.usage.outputTokens,
        costMicros: reply.usage.costMicros.toString(),
        ms: Date.now() - started,
      },
      "IA respondeu.",
    );
    return reply;
  }

  /** O pedido como ele sai da API: sem os dados pessoais, nem os que a pessoa digitou. */
  private async withoutPersonalData(userId: string, request: AiRequest): Promise<AiRequest> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { name: true },
    });
    const names = user?.name ? [user.name] : [];
    const messages = request.messages.map((message): AiMessage => {
      switch (message.role) {
        case "user":
          return { role: "user", text: redactText(message.text, names) };
        case "assistant":
          return {
            role: "assistant",
            text: redactText(message.text, names),
            ...(message.toolCalls
              ? {
                  toolCalls: message.toolCalls.map((call) => ({
                    ...call,
                    arguments: redactValue(call.arguments, names),
                  })),
                }
              : {}),
          };
        case "tool":
          return {
            role: "tool",
            toolCallId: message.toolCallId,
            result: redactValue(message.result, names),
          };
      }
    });
    return { ...request, messages };
  }
}
