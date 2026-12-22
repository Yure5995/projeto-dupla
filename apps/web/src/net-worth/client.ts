import { reserveRunway } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { fetchWithSession } from "../auth/session-fetch";

// Cliente do patrimônio (M3-29): `GET /v1/net-worth`, `POST` e `PATCH /v1/net-worth/items` e o ajuste de
// valor pela rota das contas (`POST /v1/accounts/:id/adjustments`, RF-CTA-04). Como nos cartões, em produção
// é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória.

export type ItemKind = "investment" | "asset";

export interface NetWorthItem {
  id: string;
  kind: ItemKind;
  name: string;
  value: number;
  archived: boolean;
  version: number;
}

export interface OwedLine {
  id: string;
  name: string | null;
  amount: number;
  estimated: boolean;
  kind?: string;
}

export interface NetWorthView {
  netWorth: number;
  have: { total: number; accounts: number; investments: number; assets: number };
  owe: { total: number; cards: number; debts: number; negativeAccounts: number };
  investments: NetWorthItem[];
  assets: NetWorthItem[];
  cards: OwedLine[];
  debts: OwedLine[];
  hasEstimates: boolean;
}

/** `GET /v1/net-worth/runway` (RF-IDE-78): quanto tempo a reserva aguenta sem renda. */
export interface RunwayView {
  reserve: number;
  accounts: number;
  investments: number;
  monthlyExpense: number;
  /** Meses usados na média do gasto. Vazio: só as contas recorrentes entraram. */
  months: string[];
  /** `null` quando ainda não há gasto para medir. */
  covers: { months: number; days: number } | null;
}

export interface NewItem {
  kind: ItemKind;
  name: string;
  value: number;
}

export type NetWorthResult<T> = { ok: true; value: T } | { ok: false; message: string };

export interface NetWorthClient {
  readonly mock: boolean;
  overview(): Promise<NetWorthResult<NetWorthView>>;
  runway(): Promise<NetWorthResult<RunwayView>>;
  create(input: NewItem): Promise<NetWorthResult<NetWorthItem>>;
  setValue(item: NetWorthItem, value: number): Promise<NetWorthResult<unknown>>;
  archive(item: NetWorthItem): Promise<NetWorthResult<NetWorthItem>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<NetWorthResult<T>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1${path}`, {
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
    return { ok: false, message: unexpected };
  }
  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const message = (data as { message?: unknown } | null)?.message;
    return { ok: false, message: typeof message === "string" ? message : unexpected };
  }
  return { ok: true, value: data as T };
}

export const httpNetWorthClient: NetWorthClient = {
  mock: false,
  overview: () => call<NetWorthView>("GET", "/net-worth"),
  runway: () => call<RunwayView>("GET", "/net-worth/runway"),
  create: (input) => call<NetWorthItem>("POST", "/net-worth/items", input),
  // A chave de idempotência evita gravar o ajuste duas vezes num clique duplo.
  setValue: (item, value) =>
    call<unknown>(
      "POST",
      `/accounts/${item.id}/adjustments`,
      { balance: value },
      { "Idempotency-Key": crypto.randomUUID() },
    ),
  archive: (item) =>
    call<NetWorthItem>("PATCH", `/net-worth/items/${item.id}`, {
      version: item.version,
      archived: true,
    }),
};

/** Gasto por mês inventado, só para o mock mostrar a reserva: R$ 3.000,00. */
const mockMonthlyExpense = moneyCentsSchema.parse(300_000);

/** Mock sem servidor: só investimentos e bens, sem contas, cartões nem dívidas. */
export function createMockNetWorthClient(): NetWorthClient {
  let items: NetWorthItem[] = [];
  let next = 1;
  const sum = (kind: ItemKind) =>
    items.filter((i) => i.kind === kind && !i.archived).reduce((s, i) => s + i.value, 0);
  return {
    mock: true,
    async overview() {
      const investments = sum("investment");
      const assets = sum("asset");
      return {
        ok: true,
        value: {
          netWorth: investments + assets,
          have: { total: investments + assets, accounts: 0, investments, assets },
          owe: { total: 0, cards: 0, debts: 0, negativeAccounts: 0 },
          investments: items.filter((i) => i.kind === "investment" && !i.archived),
          assets: items.filter((i) => i.kind === "asset" && !i.archived),
          cards: [],
          debts: [],
          hasEstimates: false,
        },
      };
    },
    async runway() {
      const investments = sum("investment");
      const { reserve, covers } = reserveRunway({
        balances: [moneyCentsSchema.parse(investments)],
        monthlyExpense: mockMonthlyExpense,
      });
      return {
        ok: true,
        value: {
          reserve,
          accounts: 0,
          investments,
          monthlyExpense: mockMonthlyExpense,
          months: ["2026-11", "2026-10", "2026-09"],
          covers,
        },
      };
    },
    async create(input) {
      const name = input.name.trim();
      const taken = items.some(
        (i) => !i.archived && i.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"),
      );
      if (taken)
        return { ok: false, message: "Você já tem uma conta, investimento ou bem com esse nome." };
      const item: NetWorthItem = {
        ...input,
        name,
        id: `mock-${next++}`,
        archived: false,
        version: 1,
      };
      items = [...items, item];
      return { ok: true, value: item };
    },
    async setValue(item, value) {
      items = items.map((i) => (i.id === item.id ? { ...i, value } : i));
      return { ok: true, value: null };
    },
    async archive(item) {
      const archived = { ...item, archived: true, version: item.version + 1 };
      items = items.map((i) => (i.id === item.id ? archived : i));
      return { ok: true, value: archived };
    },
  };
}

export function netWorthClient(): NetWorthClient {
  return process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1"
    ? httpNetWorthClient
    : createMockNetWorthClient();
}
