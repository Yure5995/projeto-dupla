// Cliente dos cartões (M2-08, `GET/POST/PATCH /v1/cards`).
// A web usa a API de verdade pelo próprio endereço (/api/*, que o Next repassa para a API, como no login
// do M0-09); a sessão vai no cookie. Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1,
// usa um mock em memória.

export interface CardView {
  id: string;
  name: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  archived: boolean;
  version: number;
}

export interface NewCard {
  name: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
}

export type CardResult<T> = { ok: true; value: T } | { ok: false; message: string };

export interface CardsClient {
  readonly mock: boolean;
  list(): Promise<CardResult<CardView[]>>;
  create(input: NewCard): Promise<CardResult<CardView>>;
  archive(card: CardView): Promise<CardResult<CardView>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

async function call<T>(method: string, path: string, body?: unknown): Promise<CardResult<T>> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: "include",
      headers: {
        // Contra CSRF: sem este cabeçalho a API responde 403 (docs/CONTRATO-LOGIN.md, seção 4).
        "X-Requested-With": "rumo",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch {
    return { ok: false, message: unexpected };
  }
  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const message = (data as { message?: unknown } | null)?.message;
    return { ok: false, message: typeof message === "string" ? message : unexpected };
  }
  return { ok: true, value: data as T };
}

export const httpCardsClient: CardsClient = {
  mock: false,
  async list() {
    const result = await call<{ items: CardView[] }>("GET", "/cards");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  create: (input) => call<CardView>("POST", "/cards", input),
  archive: (card) =>
    call<CardView>("PATCH", `/cards/${card.id}`, { version: card.version, archived: true }),
};

export function createMockCardsClient(): CardsClient {
  let cards: CardView[] = [];
  let next = 1;
  return {
    mock: true,
    async list() {
      return { ok: true, value: cards.filter((card) => !card.archived) };
    },
    async create(input) {
      const name = input.name.trim();
      const taken = cards.some(
        (card) =>
          !card.archived &&
          card.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"),
      );
      if (taken) return { ok: false, message: "Você já tem uma conta ou cartão com esse nome." };
      const card: CardView = { ...input, name, id: `mock-${next++}`, archived: false, version: 1 };
      cards = [...cards, card];
      return { ok: true, value: card };
    },
    async archive(card) {
      const archived = { ...card, archived: true, version: card.version + 1 };
      cards = cards.map((item) => (item.id === card.id ? archived : item));
      return { ok: true, value: archived };
    },
  };
}

export function cardsClient(): CardsClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpCardsClient : createMockCardsClient();
}
