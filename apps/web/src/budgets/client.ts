// Cliente do orçamento (M3-04, `/v1/budgets/:month`). Mesmo jeito do cliente de lançamentos: fala com a
// API pelo próprio endereço (/api/*). Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1,
// usa um mock em memória.
import { call, type CategoryOption, type Result } from "../entries/client";

export type BudgetLevel = "ok" | "warning" | "exceeded";

export interface FreeToSpend {
  month: string;
  income: number;
  committed: number;
  reserve: number;
  free: number;
  daysLeft: number;
  perDay: number;
}

export interface BudgetCategory {
  categoryId: string;
  name: string;
  limit: number;
  spent: number;
  remaining: number;
  /** Pontos-base: 10.000 = 100%. */
  used: number;
  level: BudgetLevel;
}

export interface BudgetView {
  month: string;
  exists: boolean;
  version: number | null;
  free: FreeToSpend;
  categories: BudgetCategory[];
}

export interface BudgetSuggestion {
  month: string;
  monthsUsed: number;
  categories: { categoryId: string; name: string; amount: number }[];
}

export interface SaveBudget {
  version?: number;
  reserve: number;
  limits: { categoryId: string; amount: number }[];
}

export interface BudgetClient {
  readonly mock: boolean;
  get(month: string): Promise<Result<BudgetView>>;
  save(month: string, input: SaveBudget): Promise<Result<BudgetView>>;
  copyPrevious(month: string): Promise<Result<BudgetView>>;
  suggestion(month: string): Promise<Result<BudgetSuggestion>>;
  categories(): Promise<Result<CategoryOption[]>>;
}

export const httpBudgetClient: BudgetClient = {
  mock: false,
  get: (month) => call<BudgetView>("GET", `/budgets/${month}`),
  save: (month, input) => call<BudgetView>("PUT", `/budgets/${month}`, input),
  copyPrevious: (month) => call<BudgetView>("POST", `/budgets/${month}/copy`),
  suggestion: (month) => call<BudgetSuggestion>("GET", `/budgets/${month}/suggestion`),
  async categories() {
    const result = await call<{ items: CategoryOption[] }>("GET", "/categories");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
};

/** Mesma regra do motor: aviso aos 80%, passou aos 100%, pontos-base arredondados para baixo. */
export function levelOf(limit: number, spent: number): { used: number; level: BudgetLevel } {
  const used = Math.floor((spent * 10_000) / limit);
  return { used, level: used >= 10_000 ? "exceeded" : used >= 8_000 ? "warning" : "ok" };
}

/** Mock em memória. O mês de `today` começa com orçamento; o anterior também, para dar o que copiar. */
export function createMockBudgetClient(today: string): BudgetClient {
  const leaf = (id: string, name: string): CategoryOption => ({
    id,
    name,
    kind: "expense",
    hidden: false,
    children: [],
  });
  const categories: CategoryOption[] = [
    { ...leaf("cat-alimentacao", "Alimentação"), children: [leaf("cat-mercado", "Mercado")] },
    leaf("cat-transporte", "Transporte"),
    leaf("cat-moradia", "Moradia"),
    leaf("cat-lazer", "Lazer"),
    { id: "cat-salario", name: "Salário", kind: "income", hidden: false, children: [] },
  ];
  const names = new Map(
    categories.flatMap((c) => [
      [c.id, c.name] as const,
      ...c.children.map((k) => [k.id, k.name] as const),
    ]),
  );
  // Gasto de exemplo por categoria, igual em todo mês.
  const spent: Record<string, number> = {
    "cat-alimentacao": 68_000,
    "cat-transporte": 31_000,
    "cat-moradia": 120_000,
    "cat-lazer": 9_000,
  };
  const income = 520_000;
  type Stored = {
    version: number;
    reserve: number;
    limits: { categoryId: string; amount: number }[];
  };
  const thisMonth = today.slice(0, 7);
  const [y, m] = thisMonth.split("-").map(Number) as [number, number];
  const previous = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const store = new Map<string, Stored>([
    [
      thisMonth,
      {
        version: 1,
        reserve: 50_000,
        limits: [
          { categoryId: "cat-alimentacao", amount: 80_000 },
          { categoryId: "cat-transporte", amount: 30_000 },
          { categoryId: "cat-lazer", amount: 20_000 },
        ],
      },
    ],
    [
      previous,
      { version: 1, reserve: 40_000, limits: [{ categoryId: "cat-alimentacao", amount: 75_000 }] },
    ],
  ]);

  const view = (month: string): BudgetView => {
    const stored = store.get(month);
    const reserve = stored?.reserve ?? 0;
    const committed = Object.values(spent).reduce((a, b) => a + b, 0);
    const lastDay = new Date(
      Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
    ).getUTCDate();
    const day = month < thisMonth ? lastDay : month > thisMonth ? 1 : Number(today.slice(8));
    const daysLeft = lastDay - day + 1;
    const free = income - committed - reserve;
    return {
      month,
      exists: stored !== undefined,
      version: stored?.version ?? null,
      free: {
        month,
        income,
        committed,
        reserve,
        free,
        daysLeft,
        perDay: free > 0 ? Math.floor(free / daysLeft) : 0,
      },
      categories: (stored?.limits ?? [])
        .map((limit) => {
          const used = spent[limit.categoryId] ?? 0;
          return {
            categoryId: limit.categoryId,
            name: names.get(limit.categoryId) ?? "",
            limit: limit.amount,
            spent: used,
            remaining: limit.amount - used,
            ...levelOf(limit.amount, used),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    };
  };

  return {
    mock: true,
    async get(month) {
      return { ok: true, value: view(month) };
    },
    async save(month, input) {
      const current = store.get(month);
      if ((current?.version ?? undefined) !== input.version) {
        return {
          ok: false,
          message: "O orçamento deste mês mudou em outro aparelho. Recarregue e tente de novo.",
        };
      }
      store.set(month, {
        version: (current?.version ?? 0) + 1,
        reserve: input.reserve,
        limits: input.limits,
      });
      return { ok: true, value: view(month) };
    },
    async copyPrevious(month) {
      if (store.has(month)) {
        return {
          ok: false,
          message: "Este mês já tem orçamento. Mude os limites em vez de copiar.",
        };
      }
      const [yy, mm] = month.split("-").map(Number) as [number, number];
      const before = mm === 1 ? `${yy - 1}-12` : `${yy}-${String(mm - 1).padStart(2, "0")}`;
      const source = store.get(before);
      if (!source) return { ok: false, message: "O mês anterior não tem orçamento para copiar." };
      store.set(month, { version: 1, reserve: source.reserve, limits: [...source.limits] });
      return { ok: true, value: view(month) };
    },
    async suggestion(month) {
      return {
        ok: true,
        value: {
          month,
          monthsUsed: 3,
          categories: Object.entries(spent)
            .map(([categoryId, amount]) => ({
              categoryId,
              name: names.get(categoryId) ?? "",
              amount,
            }))
            .sort((a, b) => b.amount - a.amount),
        },
      };
    },
    async categories() {
      return { ok: true, value: categories };
    },
  };
}

export function budgetClient(today: string): BudgetClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpBudgetClient : createMockBudgetClient(today);
}
