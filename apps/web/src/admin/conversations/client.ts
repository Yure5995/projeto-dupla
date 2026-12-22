import { call, failure, unexpected, type AuthResult } from "../../auth/client";

// Cliente da amostra de conversas da IA (M7-09, docs/PAINEL-ADMIN.md). Como o resto do painel: em produção é sempre
// a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa dados de exemplo.

export interface SampleMessage {
  role: "user" | "assistant";
  /** Já mascarado pela API. */
  text: string;
  sources: string[];
}

export interface SampleConversation {
  messages: SampleMessage[];
}

export interface SampleClient {
  /** Cada chamada sorteia de novo e grava na auditoria. */
  draw(): Promise<AuthResult<{ items: SampleConversation[] }>>;
}

const isMessage = (value: unknown): value is SampleMessage => {
  const { role, text, sources } = (value ?? {}) as Partial<SampleMessage>;
  return (
    (role === "user" || role === "assistant") && typeof text === "string" && Array.isArray(sources)
  );
};

const isConversation = (value: unknown): value is SampleConversation => {
  const { messages } = (value ?? {}) as Partial<SampleConversation>;
  return Array.isArray(messages) && messages.every(isMessage);
};

export const httpSampleClient: SampleClient = {
  async draw() {
    const response = await call("/api/v1/admin/conversation-sample", undefined, "GET");
    if (response?.status !== 200) return failure(response);
    const data = (await response.json().catch(() => null)) as { items?: unknown } | null;
    const items = data?.items;
    return Array.isArray(items) && items.every(isConversation)
      ? { ok: true, items }
      : { ok: false, code: "unexpected_error", message: unexpected };
  },
};

const said = (role: SampleMessage["role"], text: string, ...sources: string[]): SampleMessage => ({
  role,
  text,
  sources,
});

const examples: SampleConversation[] = [
  {
    messages: [
      said("user", "Oi, sou [nome]. Quanto tenho nas minhas contas?"),
      said("assistant", "[nome], você tem [valor] somando as suas contas.", "saldos"),
      said("user", "Dá para emprestar [valor] para o [nome]?"),
      said("assistant", "Pelo seu orçamento, sobram [valor] este mês.", "orcamento", "saldos"),
    ],
  },
  {
    messages: [
      said("user", "Em que devo investir?"),
      said("assistant", "Não posso recomendar investimentos. Procure um profissional autorizado."),
    ],
  },
];

/** Dados de exemplo. O segundo sorteio falha, para ver o erro na tela. */
export function createMockSampleClient(): SampleClient {
  let calls = 0;
  return {
    async draw() {
      calls += 1;
      return calls === 2
        ? { ok: false, code: "network_error", message: unexpected }
        : { ok: true, items: calls % 2 === 1 ? examples : [...examples].reverse() };
    },
  };
}

export function sampleClient(): SampleClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpSampleClient : createMockSampleClient();
}
