import { todayInSaoPaulo } from "@rumo/motor";
import { fetchWithSession } from "../auth/session-fetch";
import type { EntryProposal } from "../entry-proposals/client";
import { assistantCopy as text } from "./copy";

// Cliente da conversa com o assistente (M5-04, `/v1/assistant/conversations`). Como nas outras telas: em
// produção é sempre a API; no `pnpm dev`, sem NEXT_PUBLIC_AUTH_API=1, um mock em memória que nunca chama
// uma IA. `?exemplo=fora-do-ar` e `?exemplo=fim-do-dia` mostram esses dois estados, só no mock.

export interface ConversationSummary {
  id: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** Ferramentas de onde vieram os números da resposta. */
  sources: string[];
  createdAt: string;
}

export interface Conversation extends ConversationSummary {
  messages: ChatMessage[];
}

export interface Sent {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  /** Gastos para a pessoa confirmar (M5-07). Só vêm aqui: a conversa guardada não os traz. */
  proposals: EntryProposal[];
  messagesLeftToday: number;
}

/** `code` separa "assistente fora do ar" dos outros erros. */
export type Reply<T> = { ok: true; value: T } | { ok: false; message: string; code: string };

export const UNAVAILABLE = "assistant_unavailable";
/** Nome, em `sources`, da ferramenta que propõe um gasto (M5-07). */
export const PROPOSE_ENTRY = "propor_lancamento";

export interface AssistantClient {
  readonly mock: boolean;
  list(): Promise<Reply<ConversationSummary[]>>;
  create(): Promise<Reply<ConversationSummary>>;
  get(id: string): Promise<Reply<Conversation>>;
  send(id: string, message: string): Promise<Reply<Sent>>;
  remove(id: string): Promise<Reply<null>>;
}

/** Chamada às rotas `/v1/assistant`. */
export async function assistantRequest<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Reply<T>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1/assistant${path}`, {
      method,
      credentials: "include",
      headers: {
        // Contra CSRF: sem este cabeçalho a API responde 403.
        "X-Requested-With": "rumo",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch {
    return { ok: false, message: text.unexpected, code: "network" };
  }
  if (response.status === 204) return { ok: true, value: null as T };
  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const error = data as { message?: unknown; code?: unknown } | null;
    return {
      ok: false,
      message: typeof error?.message === "string" ? error.message : text.unexpected,
      code: typeof error?.code === "string" ? error.code : "unexpected",
    };
  }
  return { ok: true, value: data as T };
}

const request = <T>(method: string, path: string, body?: unknown) =>
  assistantRequest<T>(method, `/conversations${path}`, body);

const httpClient: AssistantClient = {
  mock: false,
  async list() {
    const result = await request<{ items: ConversationSummary[] }>("GET", "");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  create: () => request("POST", ""),
  get: (id) => request("GET", `/${id}`),
  send: (id, message) => request("POST", `/${id}/messages`, { text: message }),
  remove: (id) => request("DELETE", `/${id}`),
};

interface MockAnswer {
  text: string;
  sources: string[];
  proposals?: EntryProposal[];
}

function mockAnswer(message: string): MockAnswer {
  const spent = /gastei\s+(?:r\$\s*)?(\d{1,6})/i.exec(message);
  if (spent)
    return {
      text: text.mock.proposal,
      sources: [PROPOSE_ENTRY],
      proposals: [
        {
          amount: Number(spent[1]) * 100,
          date: todayInSaoPaulo(new Date()),
          accountId: /conta corrente/i.test(message) ? "conta-1" : null,
          categoryId: /mercado/i.test(message) ? "cat-mercado" : null,
        },
      ],
    };
  if (/invest|aç(ão|ões)|bitcoin/i.test(message))
    return { text: text.mock.investment, sources: [] };
  if (/tenho|saldo/i.test(message)) return { text: text.mock.balances, sources: ["saldos"] };
  if (/gastar|orçamento/i.test(message)) return { text: text.mock.budget, sources: ["orcamento"] };
  return { text: text.mock.other, sources: [] };
}

function createMockClient(): AssistantClient {
  const example = new URLSearchParams(window.location.search).get("exemplo");
  let left = example === "fim-do-dia" ? 2 : 30;
  let conversations: Conversation[] = [];
  let next = 1;
  const now = () => new Date().toISOString();
  const missing = { ok: false, message: text.unexpected, code: "not_found" } as const;
  return {
    mock: true,
    async list() {
      return { ok: true, value: conversations };
    },
    async create() {
      const conversation: Conversation = {
        id: `conversa-${next++}`,
        messageCount: 0,
        createdAt: now(),
        updatedAt: now(),
        messages: [],
      };
      conversations = [conversation, ...conversations];
      return { ok: true, value: conversation };
    },
    async get(id) {
      const found = conversations.find((item) => item.id === id);
      return found ? { ok: true, value: found } : missing;
    },
    async send(id, message) {
      // Uma espera curta, para a tela mostrar que o assistente está respondendo.
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (example === "fora-do-ar")
        return { ok: false, message: text.mock.down, code: UNAVAILABLE };
      const current = conversations.find((item) => item.id === id);
      if (!current) return missing;
      const make = (role: ChatMessage["role"], content: string, sources: string[]) => ({
        id: `mensagem-${next++}`,
        role,
        text: content,
        sources,
        createdAt: now(),
      });
      const answer = mockAnswer(message);
      const userMessage = make("user", message, []);
      const assistantMessage = make("assistant", answer.text, answer.sources);
      const updated: Conversation = {
        ...current,
        messageCount: current.messageCount + 2,
        updatedAt: now(),
        messages: [...current.messages, userMessage, assistantMessage],
      };
      conversations = [updated, ...conversations.filter((item) => item.id !== id)];
      left = Math.max(0, left - 1);
      return {
        ok: true,
        value: {
          userMessage,
          assistantMessage,
          proposals: answer.proposals ?? [],
          messagesLeftToday: left,
        },
      };
    },
    async remove(id) {
      conversations = conversations.filter((item) => item.id !== id);
      return { ok: true, value: null };
    },
  };
}

let browserMock: AssistantClient | undefined;

/** Só no navegador (dentro de efeito ou de clique). */
export function assistantClient(): AssistantClient {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1")
    return httpClient;
  return (browserMock ??= createMockClient());
}
