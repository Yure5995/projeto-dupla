import type { AiReply, AiRequest } from "./ai.types";

/**
 * Quem responde pela IA. O provedor de verdade entra depois da D-18 (M5-01), como outra classe;
 * até lá só existem o desligado e o falso. A chave do provedor fica só no cofre da hospedagem.
 */
export abstract class AiProvider {
  /** Nome curto para o log, sem nada da pessoa. */
  abstract readonly name: string;
  /** O máximo que um pedido pode custar, em milionésimos de real. Reservado no teto antes de chamar. */
  abstract maxCostMicros(request: AiRequest): bigint;
  abstract complete(request: AiRequest, signal: AbortSignal): Promise<AiReply>;
}

/** O provedor recusou ou está fora. A mensagem é só para o log. */
export class AiProviderError extends Error {
  override readonly name = "AiProviderError";
}

/** Assistente desligado (`AI_PROVIDER=off`): nenhum pedido sai da API. */
export class OffAiProvider extends AiProvider {
  readonly name = "off";

  maxCostMicros(): bigint {
    return 0n;
  }

  async complete(): Promise<AiReply> {
    throw new AiProviderError("Assistente desligado (AI_PROVIDER=off).");
  }
}

type Scripted = AiReply | Error | ((request: AiRequest) => AiReply | Promise<AiReply>);

/**
 * Testes e CI (`AI_PROVIDER=fake`): nunca chama a IA de verdade. Responde o que o teste mandou, na ordem,
 * e guarda cada pedido como ele chegou, já sem os dados pessoais, para o teste conferir.
 */
export class FakeAiProvider extends AiProvider {
  readonly name = "fake";
  readonly requests: AiRequest[] = [];
  /** Quanto cada pedido custa. Os testes do teto mudam este valor. */
  costPerCallMicros = 1_000n;
  private readonly script: Scripted[] = [];

  /** Próximas respostas, na ordem. Sem nada na fila, responde um texto fixo. */
  reply(...answers: Scripted[]): this {
    this.script.push(...answers);
    return this;
  }

  reset(): void {
    this.requests.length = 0;
    this.script.length = 0;
    this.costPerCallMicros = 1_000n;
  }

  maxCostMicros(): bigint {
    return this.costPerCallMicros;
  }

  async complete(request: AiRequest, signal: AbortSignal): Promise<AiReply> {
    this.requests.push(structuredClone(request));
    const next = this.script.shift();
    if (next instanceof Error) throw next;
    if (typeof next === "function") {
      return Promise.race([
        next(request),
        new Promise<never>((_, reject) =>
          signal.addEventListener("abort", () => reject(new AiProviderError("Tempo esgotado."))),
        ),
      ]);
    }
    return (
      next ?? {
        text: "Resposta de teste.",
        toolCalls: [],
        usage: { inputTokens: 0, outputTokens: 0, costMicros: this.costPerCallMicros },
      }
    );
  }
}
