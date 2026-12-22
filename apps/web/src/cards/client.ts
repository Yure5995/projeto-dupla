import { installmentPlan, invoiceForMonth, invoiceForPurchase, todayInSaoPaulo } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import { fetchWithSession } from "../auth/session-fetch";

// Cliente dos cartões (M2-08, `GET/POST/PATCH /v1/cards`), das compras (M2-09) e das faturas (M2-10).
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

export interface NewPurchase {
  /** Valor total em centavos. */
  amount: number;
  date: string;
  installments: number;
  categoryId?: string;
  description?: string;
}

export type Settlement = { amount: number; date: string } & (
  { kind: "payment"; fromAccountId: string } | { kind: "credit"; description: string }
);

export interface InvoiceItem {
  entryId: string;
  date: string;
  description: string | null;
  amount: number;
  installmentNumber: number | null;
  installmentCount: number | null;
}

export interface InvoiceView {
  month: string;
  opensOn: string;
  closesOn: string;
  dueOn: string;
  status: "open" | "closed" | "overdue" | "paid";
  total: number;
  items: InvoiceItem[];
}

/** Resposta de `GET /v1/cards/:id/invoices`. */
export interface InvoicesView {
  cardId: string;
  creditLimit: number;
  used: number;
  available: number;
  invoices: InvoiceView[];
}

export type CardResult<T> = { ok: true; value: T } | { ok: false; message: string };

export interface CardsClient {
  readonly mock: boolean;
  list(includeArchived?: boolean): Promise<CardResult<CardView[]>>;
  create(input: NewCard): Promise<CardResult<CardView>>;
  setArchived(card: CardView, archived: boolean): Promise<CardResult<CardView>>;
  invoices(card: CardView, count: number): Promise<CardResult<InvoicesView>>;
  purchase(card: CardView, input: NewPurchase): Promise<CardResult<unknown>>;
  settle(
    card: CardView,
    month: string,
    input: Settlement,
    key: string,
  ): Promise<CardResult<unknown>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<CardResult<T>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1${path}`, {
      method,
      credentials: "include",
      headers: {
        // Contra CSRF: sem este cabeçalho a API responde 403 (docs/CONTRATO-LOGIN.md, seção 4).
        "X-Requested-With": "rumo",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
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
  async list(includeArchived) {
    const result = await call<{ items: CardView[] }>(
      "GET",
      `/cards${includeArchived ? "?includeArchived=true" : ""}`,
    );
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  create: (input) => call<CardView>("POST", "/cards", input),
  setArchived: (card, archived) =>
    call<CardView>("PATCH", `/cards/${card.id}`, { version: card.version, archived }),
  invoices: (card, count) => call<InvoicesView>("GET", `/cards/${card.id}/invoices?count=${count}`),
  settle: (card, month, input, key) =>
    call<unknown>("POST", `/cards/${card.id}/invoices/${month}/settlements`, input, {
      "Idempotency-Key": key,
    }),
  // A chave de idempotência evita lançar a compra duas vezes num clique duplo ou numa nova tentativa.
  purchase: (card, input) =>
    call<unknown>("POST", `/cards/${card.id}/purchases`, input, {
      "Idempotency-Key": crypto.randomUUID(),
    }),
};

const nextMonth = (month: string) => {
  const [year, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
};

export function createMockCardsClient(): CardsClient {
  let cards: CardView[] = [];
  let next = 1;
  // Parcelas lançadas no mock, com o mês da fatura (pelas contas do motor).
  let items: (InvoiceItem & { cardId: string; month: string })[] = [];
  return {
    mock: true,
    async list(includeArchived) {
      return { ok: true, value: cards.filter((card) => includeArchived || !card.archived) };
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
    async setArchived(card, archived) {
      const changed = { ...card, archived, version: card.version + 1 };
      cards = cards.map((item) => (item.id === card.id ? changed : item));
      return { ok: true, value: changed };
    },
    async invoices(card, count) {
      const billing = { closingDay: card.closingDay, dueDay: card.dueDay };
      const today = todayInSaoPaulo(new Date());
      const months = [invoiceForPurchase(billing, today).month];
      while (months.length < count) months.push(nextMonth(months.at(-1)!));
      const mine = items.filter((item) => item.cardId === card.id);
      const used = mine.reduce((sum, item) => sum + item.amount, 0);
      return {
        ok: true,
        value: {
          cardId: card.id,
          creditLimit: card.creditLimit,
          used,
          available: card.creditLimit - used,
          invoices: months.map((month) => {
            const inside = mine.filter((item) => item.month === month);
            return {
              ...invoiceForMonth(billing, month),
              status:
                inside.length > 0 && inside.reduce((sum, item) => sum + item.amount, 0) === 0
                  ? ("paid" as const)
                  : ("open" as const),
              total: inside.reduce((sum, item) => sum + item.amount, 0),
              items: inside,
            };
          }),
        },
      };
    },
    async settle(card, month, input) {
      const amountDue = items
        .filter((item) => item.cardId === card.id && item.month === month)
        .reduce((sum, item) => sum + item.amount, 0);
      if (input.amount > amountDue)
        return { ok: false, message: "Confira o valor em aberto da fatura." };
      items = [
        ...items,
        {
          cardId: card.id,
          month,
          entryId: `mock-${next++}`,
          date: input.date,
          amount: -input.amount,
          description: input.kind === "credit" ? input.description : "Pagamento da fatura",
          installmentNumber: null,
          installmentCount: null,
        },
      ];
      return { ok: true, value: null };
    },
    async purchase(card, input) {
      const plan = installmentPlan(
        { closingDay: card.closingDay, dueDay: card.dueDay },
        civilDateSchema.parse(input.date),
        moneyCentsSchema.parse(input.amount),
        input.installments,
      );
      const id = next++;
      items = [
        ...items,
        ...plan.map((p) => ({
          cardId: card.id,
          month: p.invoice.month,
          entryId: `mock-${id}-${p.number}`,
          date: input.date,
          description: input.description ?? null,
          amount: p.amount,
          installmentNumber: input.installments > 1 ? p.number : null,
          installmentCount: input.installments > 1 ? input.installments : null,
        })),
      ];
      return { ok: true, value: null };
    },
  };
}

let browserMock: CardsClient | undefined;

export function cardsClient(): CardsClient {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1")
    return httpCardsClient;
  if (typeof window === "undefined") return createMockCardsClient();
  // Um só por página: o cartão cadastrado em /cartoes aparece no lançamento rápido.
  return (browserMock ??= createMockCardsClient());
}
