// Cliente do comparador e do plano escolhido (M4-05, `/v1/plan` do M4-03 e do M4-04). Mesmo jeito dos
// outros clientes: fala com a API pelo próprio endereço (/api/*). Em produção é sempre a API; fora dela,
// sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória que faz a mesma conta da API com o motor e com os
// parceiros de teste do M4-11 (valores inventados).
import {
  comparePaths,
  fitPaths,
  motorVersion,
  sortByCost,
  type MonthlySurplus,
  type PathOption,
  type PurchasePath,
} from "@rumo/motor";
import { moneyCentsSchema, type BasisPoints, type MoneyCents } from "@rumo/tipos";
import { fetchWithSession } from "../auth/session-fetch";
import { call, type Result } from "../entries/client";
import { addMonths } from "../entries/money";
import type { GoalKind, GoalView } from "../goals/client";
import { planCopy } from "./copy";

export type { PurchasePath };

/** Premissas que a pessoa pode trocar (RF-CMP-07). Sem nada, a API usa os padrões. */
export interface CompareInput {
  /** Entrada do financiamento, em centavos. */
  downPayment?: number;
  /** Prazo do consórcio e do financiamento, em meses. */
  termMonths?: number;
  bid?: {
    contemplationMonth: number;
    ownFunds: number;
    embedded?: number;
    mode?: "reduce_installment" | "reduce_term";
  };
  /** Rendimento ao mês de "juntar", em pontos-base. */
  savingsRate?: number;
}

export interface OptionPartner {
  id: string;
  name: string;
  fictitious: boolean;
}

/** Taxas usadas na conta da opção (RF-CMP-06). Só vêm as do tipo do caminho. */
export interface OptionAssumptions {
  termMonths: number | null;
  termLimited: boolean;
  validFrom: string | null;
  adminFeeRate: number | null;
  reserveFundRate: number | null;
  monthlyRate: number | null;
  upfrontFees: number | null;
  monthlyFees: number | null;
  iofRate: number | null;
  downPayment: number | null;
}

export interface PlanOption extends PathOption {
  partner: OptionPartner | null;
  fit: { highestPayment: number | null; fits: boolean | null; margin: number | null };
  commission: { rate: number; amount: number } | null;
  assumptions: OptionAssumptions;
}

export interface Comparison {
  today: string;
  motorVersion: string;
  goal: { id: string; kind: GoalKind; target: number; saved: number; desiredMonth: string };
  surplus: MonthlySurplus;
  assumptions: { savingsMonthlyRate: number; savingsMonthlyDeposit: number };
  /** Do menor custo total para o maior; os que não chegam ao bem no fim (RF-CMP-04). */
  options: PlanOption[];
}

/** Plano escolhido (RF-CMP-08), com a versão do motor que fez a conta. */
export interface PlanView {
  id: string;
  path: PurchasePath;
  chosenAt: string;
  motorVersion: string;
  inputs: CompareInput;
  today: string;
  goal: Comparison["goal"];
  surplusAvailable: number;
  option: PlanOption;
}

export interface ChoosePlan {
  path: PurchasePath;
  partnerId: string | null;
  inputs: CompareInput;
}

export interface PlanClient {
  readonly mock: boolean;
  /** `goal` só serve ao mock: a API lê a meta da pessoa. */
  compare(input: CompareInput, goal: GoalView): Promise<Result<Comparison>>;
  current(): Promise<Result<PlanView | null>>;
  /** `key` é a chave de idempotência: a mesma numa nova tentativa da mesma escolha. */
  choose(input: ChoosePlan, key: string, goal: GoalView): Promise<Result<PlanView>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

// O `call` dos lançamentos não manda cabeçalho extra; escolher o plano leva a chave de idempotência.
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

export const httpPlanClient: PlanClient = {
  mock: false,
  compare: (input) => call<Comparison>("POST", "/plan/compare", input),
  async current() {
    const result = await call<{ plan: PlanView | null }>("GET", "/plan");
    return result.ok ? { ok: true, value: result.value.plan } : result;
  },
  choose: (input, key) => postWithKey<PlanView>("/plan", input, key),
};

// ---- Mock: a mesma conta da API (M4-03), com os parceiros de teste do M4-11 ----

type MockTerms = {
  partner: OptionPartner & { kind: "consortium" | "financing" };
  maxMonths: number;
  commissionRate: number;
  adminFeeRate?: number;
  reserveFundRate?: number;
  monthlyRate?: number;
  upfrontFees?: number;
  monthlyFees?: number;
  iofRate?: number;
};

const consortiumPartner = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Consórcio Teste (fictício)",
  fictitious: true,
  kind: "consortium" as const,
};
const financingPartner = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "Financiamento Teste (fictício)",
  fictitious: true,
  kind: "financing" as const,
};

/** Os mesmos valores de `apps/api/prisma/data/partners.test.json`. */
const mockTerms: Record<GoalKind, MockTerms[]> = {
  car: [
    {
      partner: consortiumPartner,
      maxMonths: 80,
      commissionRate: 100,
      adminFeeRate: 1500,
      reserveFundRate: 200,
    },
    {
      partner: financingPartner,
      maxMonths: 60,
      commissionRate: 100,
      monthlyRate: 200,
      upfrontFees: 100000,
      monthlyFees: 5000,
      iofRate: 300,
    },
  ],
  motorcycle: [
    {
      partner: consortiumPartner,
      maxMonths: 60,
      commissionRate: 100,
      adminFeeRate: 1800,
      reserveFundRate: 200,
    },
    {
      partner: financingPartner,
      maxMonths: 48,
      commissionRate: 100,
      monthlyRate: 250,
      upfrontFees: 50000,
      monthlyFees: 3000,
      iofRate: 300,
    },
  ],
  real_estate: [
    {
      partner: consortiumPartner,
      maxMonths: 200,
      commissionRate: 100,
      adminFeeRate: 2000,
      reserveFundRate: 200,
    },
    {
      partner: financingPartner,
      maxMonths: 360,
      commissionRate: 100,
      monthlyRate: 100,
      upfrontFees: 300000,
      monthlyFees: 10000,
      iofRate: 0,
    },
  ],
};

/** Sobra de exemplo: R$ 1.400,00 por mês, sem mudança das recorrentes. */
export const mockSurplus = 140000;
const mockValidFrom = "2026-12-01";
const mockSavingsRate = 50;

const cents = (value: number): MoneyCents => moneyCentsSchema.parse(value);
const points = (value: number) => value as BasisPoints;
const share = (amount: number, rate: number) => Math.floor((amount * rate) / 10_000);

const noAssumptions: OptionAssumptions = {
  termMonths: null,
  termLimited: false,
  validFrom: null,
  adminFeeRate: null,
  reserveFundRate: null,
  monthlyRate: null,
  upfrontFees: null,
  monthlyFees: null,
  iofRate: null,
  downPayment: null,
};

function withExtras(
  option: PathOption,
  partner: OptionPartner | null,
  commission: PlanOption["commission"],
  assumptions: OptionAssumptions,
): PlanOption {
  return {
    ...option,
    partner,
    commission,
    assumptions,
    fit: { highestPayment: null, fits: null, margin: null },
  };
}

function partnerOptions(
  row: MockTerms,
  price: MoneyCents,
  saved: MoneyCents,
  input: CompareInput,
): PlanOption[] {
  const termMonths = Math.min(input.termMonths ?? row.maxMonths, row.maxMonths);
  const { kind, ...partner } = row.partner;
  const base: OptionAssumptions = {
    ...noAssumptions,
    termMonths,
    termLimited: input.termMonths !== undefined && input.termMonths > row.maxMonths,
    validFrom: mockValidFrom,
  };
  if (kind === "consortium") {
    const assumptions = {
      ...base,
      adminFeeRate: row.adminFeeRate ?? 0,
      reserveFundRate: row.reserveFundRate ?? 0,
    };
    const commission = { rate: row.commissionRate, amount: share(price, row.commissionRate) };
    return comparePaths({
      assetPrice: price,
      savedAmount: saved,
      consortium: {
        plan: {
          creditAmount: price,
          termMonths,
          adminFeeRate: points(assumptions.adminFeeRate),
          reserveFundRate: points(assumptions.reserveFundRate),
        },
        ...(input.bid
          ? {
              bid: {
                contemplationMonth: input.bid.contemplationMonth,
                ownFunds: cents(input.bid.ownFunds),
                embedded: cents(input.bid.embedded ?? 0),
                mode: input.bid.mode ?? "reduce_installment",
              },
            }
          : {}),
      },
    }).map((option) => withExtras(option, partner, commission, assumptions));
  }
  const downPayment = input.downPayment ?? saved;
  const assumptions = {
    ...base,
    monthlyRate: row.monthlyRate ?? 0,
    upfrontFees: row.upfrontFees ?? 0,
    monthlyFees: row.monthlyFees ?? 0,
    iofRate: row.iofRate ?? 0,
    downPayment,
  };
  const financed = Math.max(price - downPayment, 0);
  const commission = { rate: row.commissionRate, amount: share(financed, row.commissionRate) };
  return comparePaths({
    assetPrice: price,
    savedAmount: saved,
    financing: {
      monthlyRate: points(assumptions.monthlyRate),
      months: termMonths,
      downPayment: cents(downPayment),
      costs: {
        upfrontFees: cents(assumptions.upfrontFees),
        monthlyFees: cents(assumptions.monthlyFees),
        iofRate: points(assumptions.iofRate),
      },
    },
  }).map((option) => withExtras(option, partner, commission, assumptions));
}

/** O comparador do mock: a mesma conta da API, com a sobra de exemplo. */
export function mockCompare(input: CompareInput, goal: GoalView): Result<Comparison> {
  const price = cents(goal.target);
  const saved = cents(goal.progress.saved);
  const savingsRate = input.savingsRate ?? mockSavingsRate;
  const month = goal.today.slice(0, 7);
  const surplus: MonthlySurplus = {
    months: [1, 2, 3].map((back) => addMonths(month, -back)),
    averageSurplus: cents(mockSurplus),
    recurringChange: cents(0),
    available: cents(mockSurplus),
  };
  const options: PlanOption[] = [];
  try {
    for (const option of comparePaths({
      assetPrice: price,
      savedAmount: saved,
      savings: { monthlyDeposit: cents(mockSurplus), monthlyRate: points(savingsRate) },
    })) {
      options.push(withExtras(option, null, null, noAssumptions));
    }
    for (const row of mockTerms[goal.kind])
      options.push(...partnerOptions(row, price, saved, input));
  } catch (error) {
    if (error instanceof RangeError) return { ok: false, message: error.message };
    throw error;
  }
  const sorted = sortByCost(options);
  const fits = fitPaths(sorted, surplus.available);
  return {
    ok: true,
    value: {
      today: goal.today,
      motorVersion,
      goal: {
        id: goal.id,
        kind: goal.kind,
        target: price,
        saved,
        desiredMonth: goal.desiredMonth,
      },
      surplus,
      assumptions: { savingsMonthlyRate: savingsRate, savingsMonthlyDeposit: mockSurplus },
      options: sorted.map((option, index) => {
        const { highestPayment, fits: fitsSurplus, margin } = fits[index]!;
        return { ...option, fit: { highestPayment, fits: fitsSurplus, margin } };
      }),
    },
  };
}

/** Mock em memória, que começa sem plano. Some ao recarregar a página. */
export function createMockPlanClient(): PlanClient {
  let plan: PlanView | null = null;
  let next = 1;
  const seen = new Map<string, PlanView>();
  return {
    mock: true,
    async compare(input, goal) {
      return mockCompare(input, goal);
    },
    async current() {
      return { ok: true, value: plan };
    },
    async choose(input, key, goal) {
      const repeated = seen.get(key);
      if (repeated) return { ok: true, value: repeated };
      const comparison = mockCompare(input.inputs, goal);
      if (!comparison.ok) return comparison;
      const option = comparison.value.options.find(
        (o) => o.path === input.path && (o.partner?.id ?? null) === input.partnerId,
      );
      if (!option || !option.reachable) {
        return { ok: false, message: planCopy.errors.optionUnavailable };
      }
      plan = {
        id: `mock-plano-${next++}`,
        path: option.path,
        chosenAt: new Date().toISOString(),
        motorVersion: comparison.value.motorVersion,
        inputs: input.inputs,
        today: comparison.value.today,
        goal: comparison.value.goal,
        surplusAvailable: comparison.value.surplus.available,
        option,
      };
      seen.set(key, plan);
      return { ok: true, value: plan };
    },
  };
}

export function planClient(): PlanClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpPlanClient : createMockPlanClient();
}
