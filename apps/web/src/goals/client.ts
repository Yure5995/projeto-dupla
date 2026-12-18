// Cliente da meta (M4-10, `/v1/goal` do M4-09). Mesmo jeito dos outros clientes: fala com a API pelo
// próprio endereço (/api/*). Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um
// mock em memória que faz a mesma conta do progresso (o motor, M4-08).
import { goalProgress, maxGoalMonths, type GoalProgress } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import { fetchWithSession } from "../auth/session-fetch";
import { call, type Result } from "../entries/client";
import { addMonths } from "../entries/money";
import { goalCopy } from "./copy";

/** O mesmo tipo de bem dos parceiros (M4-11). */
export type GoalKind = "car" | "motorcycle" | "real_estate";

export const goalKinds: readonly GoalKind[] = ["car", "motorcycle", "real_estate"];

export interface GoalView {
  id: string;
  kind: GoalKind;
  /** Valor do bem, em centavos. */
  target: number;
  /** O que já estava guardado quando a pessoa criou a meta, em centavos. */
  initial: number;
  /** Prazo desejado, AAAA-MM. */
  desiredMonth: string;
  version: number;
  /** Dia usado na conta, em São Paulo. */
  today: string;
  progress: GoalProgress;
}

export interface Contribution {
  id: string;
  date: string;
  amount: number;
}

export interface NewGoal {
  kind: GoalKind;
  target: number;
  initial: number;
  desiredMonth: string;
}

/** Só o que mudou, mais a versão. */
export type GoalChanges = { version: number } & Partial<NewGoal>;

export interface NewContribution {
  date: string;
  amount: number;
}

export interface GoalClient {
  readonly mock: boolean;
  get(): Promise<Result<GoalView | null>>;
  create(input: NewGoal): Promise<Result<GoalView>>;
  update(changes: GoalChanges): Promise<Result<GoalView>>;
  remove(): Promise<Result<null>>;
  contributions(): Promise<Result<Contribution[]>>;
  /** `key` é a chave de idempotência: a mesma em uma nova tentativa do mesmo aporte. */
  contribute(
    input: NewContribution,
    key: string,
  ): Promise<Result<{ contribution: Contribution; goal: GoalView }>>;
  removeContribution(id: string): Promise<Result<null>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

// O `call` dos lançamentos não manda cabeçalho extra; o aporte precisa da chave de idempotência.
async function postWithKey<T>(path: string, body: unknown, key: string): Promise<Result<T>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1${path}`, {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Requested-With": "rumo",
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: JSON.stringify(body),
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

export const httpGoalClient: GoalClient = {
  mock: false,
  async get() {
    const result = await call<{ goal: GoalView | null }>("GET", "/goal");
    return result.ok ? { ok: true, value: result.value.goal } : result;
  },
  create: (input) => call<GoalView>("POST", "/goal", input),
  update: (changes) => call<GoalView>("PATCH", "/goal", changes),
  remove: () => call<null>("DELETE", "/goal"),
  async contributions() {
    const result = await call<{ items: Contribution[] }>("GET", "/goal/contributions");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  contribute: (input, key) => postWithKey("/goal/contributions", input, key),
  removeContribution: (id) => call<null>("DELETE", `/goal/contributions/${id}`),
};

/** Mesmas regras de prazo da API: nem antes deste mês, nem depois de 50 anos. */
export function monthProblem(month: string, today: string): string | null {
  const current = today.slice(0, 7);
  if (month < current) return goalCopy.errors.monthInPast;
  if (month > addMonths(current, maxGoalMonths)) return goalCopy.errors.monthTooFar;
  return null;
}

/** Mock em memória, que começa sem meta. Some ao recarregar a página. */
export function createMockGoalClient(today: string): GoalClient {
  let goal: Omit<GoalView, "progress" | "today"> | null = null;
  let items: Contribution[] = [];
  let next = 1;
  const seen = new Map<string, { contribution: Contribution; goal: GoalView }>();

  const view = (): GoalView | null =>
    goal && {
      ...goal,
      today,
      progress: goalProgress({
        target: moneyCentsSchema.parse(goal.target),
        initial: moneyCentsSchema.parse(goal.initial),
        contributions: items.map((item) => ({
          date: civilDateSchema.parse(item.date),
          amount: moneyCentsSchema.parse(item.amount),
        })),
        today: civilDateSchema.parse(today),
        desiredMonth: goal.desiredMonth,
      }),
    };
  const missing = { ok: false as const, message: goalCopy.errors.notFound };

  return {
    mock: true,
    async get() {
      return { ok: true, value: view() };
    },
    async create(input) {
      if (goal) return { ok: false, message: goalCopy.errors.alreadyExists };
      const problem = monthProblem(input.desiredMonth, today);
      if (problem) return { ok: false, message: problem };
      goal = { ...input, id: `mock-meta-${next++}`, version: 1 };
      return { ok: true, value: view()! };
    },
    async update({ version, ...changes }) {
      if (!goal) return missing;
      if (version !== goal.version) return { ok: false, message: goalCopy.errors.versionConflict };
      if (changes.desiredMonth !== undefined && changes.desiredMonth !== goal.desiredMonth) {
        const problem = monthProblem(changes.desiredMonth, today);
        if (problem) return { ok: false, message: problem };
      }
      goal = { ...goal, ...changes, version: version + 1 };
      return { ok: true, value: view()! };
    },
    async remove() {
      if (!goal) return missing;
      goal = null;
      items = [];
      return { ok: true, value: null };
    },
    async contributions() {
      if (!goal) return missing;
      return { ok: true, value: items };
    },
    async contribute(input, key) {
      const repeated = seen.get(key);
      if (repeated) return { ok: true, value: repeated };
      if (!goal) return missing;
      if (input.date > today) return { ok: false, message: goalCopy.errors.futureDate };
      const contribution = { ...input, id: `mock-aporte-${next++}` };
      // Do mais novo para o mais velho, como a API.
      items = [contribution, ...items].sort((a, b) => b.date.localeCompare(a.date));
      const value = { contribution, goal: view()! };
      seen.set(key, value);
      return { ok: true, value };
    },
    async removeContribution(id) {
      if (!items.some((item) => item.id === id)) {
        return { ok: false, message: goalCopy.errors.contributionNotFound };
      }
      items = items.filter((item) => item.id !== id);
      return { ok: true, value: null };
    },
  };
}

export function goalClient(today: string): GoalClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpGoalClient : createMockGoalClient(today);
}
