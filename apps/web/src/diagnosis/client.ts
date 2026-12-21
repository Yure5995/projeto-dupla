import { debtOverview, monthSummary } from "@rumo/motor";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { authClient } from "../auth/client";
import { fetchWithSession } from "../auth/session-fetch";
import {
  call,
  createMockEntriesClient,
  httpEntriesClient,
  type AccountOption,
  type CategoryOption,
  type Result,
} from "../entries/client";
import { addMonths, monthBounds } from "../entries/money";
import { createHttpRecurrencesClient, type RecurrenceView } from "../recurrences/client";
import type { DebtItem, MonthlyItem } from "./answers";
import type { Goal } from "./draft";

// Cliente do diagnóstico (M2-25, `POST /v1/diagnosis` do M2-14). Em produção é sempre a API; fora dela, sem
// NEXT_PUBLIC_AUTH_API=1, um mock em memória que começa sem conta nenhuma, como quem acabou de chegar.

export interface DiagnosisInput {
  goal: Goal;
  durationSeconds: number;
  accountId?: string;
  incomes: MonthlyItem[];
  fixedExpenses: MonthlyItem[];
  debts: DebtItem[];
}

export interface DebtsView {
  debts: { id: string; remainingPrincipal: number | null }[];
  totalMonthlyPayment: number;
}

/** O "Deve" do Início (M2-26): contas a pagar e dívidas. O retrato mostra o mesmo número. */
export interface OwedView {
  owed: number;
  debtsWithoutBalance: number;
}

export interface DiagnosisClient {
  readonly mock: boolean;
  /** Quem está na conta, ou `null` sem login. */
  owner(): Promise<Result<string | null>>;
  accounts(): Promise<Result<AccountOption[]>>;
  createAccount(name: string, openingBalance: number): Promise<Result<AccountOption>>;
  categories(): Promise<Result<CategoryOption[]>>;
  recurrences(): Promise<Result<RecurrenceView[]>>;
  debts(): Promise<Result<DebtsView>>;
  owed(): Promise<Result<OwedView>>;
  /** `alreadySaved`: uma tentativa anterior com esta chave já tinha gravado outras respostas. */
  complete(input: DiagnosisInput, key: string): Promise<Result<{ alreadySaved: boolean }>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

const createHttpDiagnosisClient = (today: string): DiagnosisClient => ({
  mock: false,
  async owner() {
    const result = await authClient().currentUser();
    return result.ok ? { ok: true, value: result.user?.id ?? null } : result;
  },
  accounts: () => httpEntriesClient.accounts(),
  createAccount: (name, openingBalance) =>
    call<AccountOption>("POST", "/accounts", { kind: "checking", name, openingBalance }),
  categories: () => httpEntriesClient.categories(),
  recurrences: () => createHttpRecurrencesClient(today).list(),
  debts: () => call<DebtsView>("GET", "/debts"),
  owed: () => call<OwedView>("GET", "/home/summary"),
  async complete(input, key) {
    try {
      const response = await fetchWithSession("/api/v1/diagnosis", {
        method: "POST",
        credentials: "include",
        headers: {
          "X-Requested-With": "rumo",
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(input),
      });
      if (response.ok) return { ok: true, value: { alreadySaved: false } };
      const data = (await response.json().catch(() => null)) as {
        code?: unknown;
        message?: unknown;
      } | null;
      // A chave só fica guardada na API quando o trabalho deu certo: o primeiro envio valeu.
      if (data?.code === "idempotency_key_reused")
        return { ok: true, value: { alreadySaved: true } };
      return {
        ok: false,
        message: typeof data?.message === "string" ? data.message : unexpected,
      };
    } catch {
      return { ok: false, message: unexpected };
    }
  },
});

export function createMockDiagnosisClient(today: string): DiagnosisClient {
  const entries = createMockEntriesClient(today);
  const keys = new Set<string>();
  const accounts: AccountOption[] = [];
  const recurrences: RecurrenceView[] = [];
  const debts: (DebtItem & { id: string })[] = [];
  let next = 1;
  const month = monthBounds(addMonths(today.slice(0, 7), 1));
  const add = (kind: "income" | "expense", accountId: string, item: MonthlyItem) => {
    const last = Number(month.to.slice(8));
    const date = `${month.from.slice(0, 8)}${String(Math.min(item.dayOfMonth, last)).padStart(2, "0")}`;
    recurrences.push({
      id: `diag-${next++}`,
      kind,
      amount: item.amount,
      accountId,
      categoryId: item.categoryId ?? null,
      description: item.description ?? null,
      isSubscription: false,
      frequency: "monthly",
      interval: 1,
      startDate: date,
      endDate: null,
      count: null,
      nextOccurrence: date,
      version: 1,
    });
  };
  return {
    mock: true,
    owner: async () => ({ ok: true, value: "preview" }),
    accounts: async () => ({ ok: true, value: [...accounts] }),
    async createAccount(name) {
      const account = { id: `diag-conta-${next++}`, name };
      accounts.push(account);
      return { ok: true, value: account };
    },
    categories: () => entries.categories(),
    recurrences: async () => ({ ok: true, value: [...recurrences] }),
    async debts() {
      const overview = debtOverview(
        debts.map((debt) => ({
          id: debt.id,
          remainingInstallments: debt.remainingInstallments,
          monthlyPayment: moneyCentsSchema.parse(debt.monthlyPayment),
          remainingPrincipal:
            debt.remainingPrincipal === null
              ? null
              : moneyCentsSchema.parse(debt.remainingPrincipal),
          monthlyRate: debt.monthlyRate === null ? null : basisPointsSchema.parse(debt.monthlyRate),
        })),
        moneyCentsSchema.parse(0),
      );
      return { ok: true, value: overview };
    },
    async owed() {
      const known = debts.flatMap(({ remainingPrincipal }) =>
        remainingPrincipal === null ? [] : [moneyCentsSchema.parse(remainingPrincipal)],
      );
      const { owed } = monthSummary([], today.slice(0, 7), { debts: known });
      return { ok: true, value: { owed, debtsWithoutBalance: debts.length - known.length } };
    },
    async complete(input, key) {
      if (!keys.has(key)) {
        keys.add(key);
        for (const item of input.incomes) add("income", input.accountId!, item);
        for (const item of input.fixedExpenses) add("expense", input.accountId!, item);
        for (const debt of input.debts) debts.push({ ...debt, id: `diag-divida-${next++}` });
      }
      return { ok: true, value: { alreadySaved: false } };
    },
  };
}

let browserMock: DiagnosisClient | undefined;

export function diagnosisClient(today: string): DiagnosisClient {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1")
    return createHttpDiagnosisClient(today);
  return (browserMock ??= createMockDiagnosisClient(today));
}
