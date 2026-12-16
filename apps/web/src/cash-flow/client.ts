// Cliente do fluxo de caixa (M3-07, `GET /v1/cash-flow`, do M3-06). Fala com a API pelo próprio endereço
// (/api/*). Em produção é sempre a API, como no login (#123): uma variável faltando na Vercel não pode
// mostrar saldo de exemplo. Fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock com dados de exemplo.
import { call, type Result } from "../entries/client";

export interface CashFlowDay {
  date: string;
  /** Tudo que entra no dia, em centavos, positivo. */
  inflow: number;
  /** Tudo que sai no dia, em centavos, positivo. */
  outflow: number;
  /** Saldo no fim do dia. */
  balance: number;
}

export interface CashFlowView {
  today: string;
  /** Contas de dinheiro que entraram na previsão. Sem nenhuma, `days` vem vazio. */
  accountIds: string[];
  /** Saldo de agora, antes do que ainda vai acontecer hoje. */
  opening: number;
  days: CashFlowDay[];
  /** Primeiro dia que termina negativo (RF-FLX-02). */
  firstNegative: string | null;
  lowest: { date: string; balance: number };
}

export interface CashFlowClient {
  readonly mock: boolean;
  get(days?: number): Promise<Result<CashFlowView>>;
}

export const httpCashFlowClient: CashFlowClient = {
  mock: false,
  get: (days = 30) =>
    call<CashFlowView>("GET", `/cash-flow?${new URLSearchParams({ days: String(days) })}`),
};

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Mock com dados de exemplo: o saldo fica negativo no 12º dia (aluguel depois da fatura) e volta com
 * o salário. Dá para ver o aviso e a parte vermelha do gráfico sem a API.
 */
export function createMockCashFlowClient(today: string): CashFlowClient {
  const opening = 245_000;
  // Dias depois de hoje → [entra, sai].
  const moves: Record<number, [number, number]> = {
    3: [0, 18_000],
    8: [0, 160_000],
    12: [0, 120_000],
    20: [520_000, 0],
    24: [0, 45_000],
  };
  return {
    mock: true,
    async get(count = 30) {
      let balance = opening;
      const days: CashFlowDay[] = [];
      for (let i = 0; i <= count; i++) {
        const [inflow, outflow] = moves[i] ?? [0, 0];
        balance += inflow - outflow;
        days.push({ date: addDays(today, i), inflow, outflow, balance });
      }
      const lowest = days.reduce((low, day) => (day.balance < low.balance ? day : low));
      return {
        ok: true,
        value: {
          today,
          accountIds: ["acc-banco", "acc-carteira"],
          opening,
          days,
          firstNegative: days.find((day) => day.balance < 0)?.date ?? null,
          lowest: { date: lowest.date, balance: lowest.balance },
        },
      };
    },
  };
}

export function cashFlowClient(today: string): CashFlowClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpCashFlowClient : createMockCashFlowClient(today);
}
