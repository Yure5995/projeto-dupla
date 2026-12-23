import { Injectable } from "@nestjs/common";
import {
  comparePaths,
  fitPaths,
  monthlySurplus,
  monthRange,
  motorVersion,
  sortByCost,
} from "@rumo/motor";
import type { MonthlySurplus, PathFit, PathOption, SurplusRecurrence } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate, Entry, MoneyCents, RecurrenceRule } from "@rumo/tipos";

import { UsageEventsService } from "../analytics/usage-events.service";
import {
  addMonthsCivil,
  civilDateToDb,
  dbToCivilDate,
  firstOfMonth,
  todayInSaoPaulo,
} from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import type { Prisma } from "../generated/prisma/client";
import { GoalsService } from "../goals/goals.service";
import type { GoalKind } from "../goals/goals.service";
import { SpacesService } from "../spaces/spaces.service";
import { DEFAULT_SAVINGS_MONTHLY_RATE } from "./plans.assumptions";
import { PlanErrors } from "./plans.errors";
import type { ChoosePlanInput, CompareInput } from "./plans.schemas";

/** Parceiro que oferece a opção. `null` em "juntar". */
export interface OptionPartner {
  id: string;
  name: string;
  /** Parceiro de teste, com valores inventados (só fora de produção). */
  fictitious: boolean;
}

/** Taxas usadas na conta da opção (RF-CMP-06). Só vêm as do tipo do caminho. */
export interface OptionAssumptions {
  /** Prazo usado, em meses. */
  termMonths: number | null;
  /** O prazo pedido passou do máximo do parceiro e foi limitado. */
  termLimited: boolean;
  /** Data a partir da qual valem as taxas do parceiro. */
  validFrom: string | null;
  adminFeeRate: BasisPoints | null;
  reserveFundRate: BasisPoints | null;
  monthlyRate: BasisPoints | null;
  upfrontFees: MoneyCents | null;
  monthlyFees: MoneyCents | null;
  iofRate: BasisPoints | null;
  /** Financiamento: entrada usada. */
  downPayment: MoneyCents | null;
}

/** Comissão do Rumo na opção (RF-CMP-05). Nunca muda a ordem (RF-CMP-04). */
export interface OptionCommission {
  /** Pontos-base sobre a carta (consórcio) ou o valor financiado (financiamento). */
  rate: BasisPoints;
  amount: MoneyCents;
}

export interface PlanOption extends PathOption {
  partner: OptionPartner | null;
  fit: Omit<PathFit, "path">;
  commission: OptionCommission | null;
  assumptions: OptionAssumptions;
}

export interface Comparison {
  /** Dia da conta, em São Paulo (RF-CMP-06). */
  today: string;
  motorVersion: string;
  goal: { id: string; kind: GoalKind; target: MoneyCents; saved: MoneyCents; desiredMonth: string };
  /** Quanto sobra por mês para a meta (M4-02), com os meses usados na média. */
  surplus: MonthlySurplus;
  /** Premissas gerais. As de cada parceiro vêm em cada opção. */
  assumptions: { savingsMonthlyRate: BasisPoints; savingsMonthlyDeposit: MoneyCents };
  /** Do menor custo total para o maior; os que não chegam ao bem no fim (RF-CMP-04). */
  options: PlanOption[];
}

/** Plano escolhido (RF-CMP-08): a opção como saiu do comparador na hora, com as premissas usadas. */
export interface PlanView {
  id: string;
  path: PlanOption["path"];
  chosenAt: string;
  /** Versão do motor que fez a conta (RNF-MOT-06). */
  motorVersion: string;
  /** Premissas que a pessoa mandou ao comparador. */
  inputs: CompareInput;
  /** Dia da conta, a meta e a sobra daquele dia. */
  today: string;
  goal: Comparison["goal"];
  surplusAvailable: MoneyCents;
  option: PlanOption;
}

/** O que fica no `snapshot` do plano. */
type PlanSnapshot = Pick<PlanView, "today" | "goal" | "surplusAvailable" | "option">;

/** A escolha já conferida com o comparador, pronta para gravar. */
export interface PreparedChoice {
  comparison: Comparison;
  option: PlanOption;
  partnerId: string | null;
  inputs: CompareInput;
}

type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];

const planSelect = {
  id: true,
  path: true,
  inputs: true,
  snapshot: true,
  motorVersion: true,
  chosenAt: true,
} as const;

type PlanRow = {
  id: string;
  path: PlanOption["path"];
  inputs: Prisma.JsonValue;
  snapshot: Prisma.JsonValue;
  motorVersion: string;
  chosenAt: Date;
};

type TermsRow = {
  validFrom: Date;
  maxMonths: number;
  commissionRate: number;
  adminFeeRate: number | null;
  reserveFundRate: number | null;
  monthlyRate: number | null;
  upfrontFees: bigint | null;
  monthlyFees: bigint | null;
  iofRate: number | null;
  partner: { id: string; name: string; kind: "consortium" | "financing"; fictitious: boolean };
};

const cents = (value: bigint | number): MoneyCents => moneyCentsSchema.parse(Number(value));
const civil = (value: string): CivilDate => civilDateSchema.parse(value);
const points = (value: number) => value as BasisPoints;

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

/**
 * Comparador na API (M4-03, RF-CMP-03, 05, 06, 07): a meta da pessoa, a sobra calculada dos dados
 * dela e as taxas de cada parceiro, pela conta do motor (M4-01, M4-02). Só lê: não grava nada além do
 * evento de uso. Lê a meta e os parceiros sem mexer nas tabelas deles.
 */
@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly goals: GoalsService,
    private readonly usage: UsageEventsService,
  ) {}

  async compare(
    userId: string,
    input: CompareInput,
    today = todayInSaoPaulo(),
    opts: { track?: boolean } = {},
  ): Promise<Comparison> {
    const goal = await this.goals.get(userId, today);
    if (!goal) throw PlanErrors.noGoal();
    const spaceId = await this.spaces.personalSpaceId(userId);
    const month = today.slice(0, 7);
    const [surplus, terms] = await Promise.all([
      this.surplus(spaceId, month),
      this.currentTerms(goal.kind, today),
    ]);

    const price = goal.target;
    const saved = goal.progress.saved;
    const savingsRate = points(input.savingsRate ?? DEFAULT_SAVINGS_MONTHLY_RATE);
    // Juntar guarda o que sobra por mês; mês no vermelho guarda zero.
    const deposit = cents(surplus.available > 0 ? surplus.available : 0);

    const options: PlanOption[] = [];
    run(() => {
      for (const option of comparePaths({
        assetPrice: price,
        savedAmount: saved,
        savings: { monthlyDeposit: deposit, monthlyRate: savingsRate },
      })) {
        options.push(withExtras(option, null, null, noAssumptions));
      }
      for (const row of terms) options.push(...partnerOptions(row, price, saved, input));
    });

    const sorted = sortByCost(options);
    const fits = fitPaths(sorted, surplus.available);
    const result: Comparison = {
      today,
      motorVersion,
      goal: {
        id: goal.id,
        kind: goal.kind,
        target: price,
        saved,
        desiredMonth: goal.desiredMonth,
      },
      surplus,
      assumptions: { savingsMonthlyRate: savingsRate, savingsMonthlyDeposit: deposit },
      options: sorted.map((option, index) => {
        const { highestPayment, fits: fitsSurplus, margin } = fits[index]!;
        return { ...option, fit: { highestPayment, fits: fitsSurplus, margin } };
      }),
    };
    // Só o tipo do bem e quantas opções saíram: nenhum valor nem dado pessoal.
    if (opts.track !== false) {
      await this.usage.track("plan_generated", { kind: goal.kind, options: result.options.length });
    }
    return result;
  }

  /** O plano escolhido agora, ou null se a pessoa ainda não escolheu (ou apagou a meta). */
  async current(userId: string): Promise<PlanView | null> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const row = await this.prisma.plan.findFirst({
      where: { goal: { spaceId }, replacedAt: null },
      select: planSelect,
    });
    return row ? toView(row) : null;
  }

  /**
   * Escolhe um caminho (RF-CMP-08) em duas partes: `prepareChoice` refaz a conta com as premissas e acha
   * a opção; `chooseInTx` guarda. O plano que valia ganha `replacedAt` e fica guardado, para medir quem
   * muda de caminho. Devolve o caminho anterior.
   */
  async prepareChoice(
    userId: string,
    input: ChoosePlanInput,
    today = todayInSaoPaulo(),
  ): Promise<PreparedChoice> {
    const comparison = await this.compare(userId, input.inputs, today, { track: false });
    const partnerId = input.partnerId ?? null;
    const option = comparison.options.find(
      (o) => o.path === input.path && (o.partner?.id ?? null) === partnerId,
    );
    if (!option || !option.reachable) throw PlanErrors.optionUnavailable();
    return { comparison, option, partnerId, inputs: input.inputs };
  }

  /** Grava a escolha já calculada por `prepareChoice`. Só escreve: a conta fica fora da transação. */
  async chooseInTx(
    tx: Tx,
    prepared: PreparedChoice,
  ): Promise<{ plan: PlanView; previousPath: PlanOption["path"] | null }> {
    const { comparison, option, partnerId } = prepared;

    // Trava a meta: duas escolhas ao mesmo tempo não deixam dois planos valendo.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM goals WHERE id = ${comparison.goal.id}::uuid FOR UPDATE`;
    if (locked.length === 0) throw PlanErrors.noGoal();
    const previous = await tx.plan.findFirst({
      where: { goalId: comparison.goal.id, replacedAt: null },
      select: { id: true, path: true },
    });
    if (previous) {
      await tx.plan.update({ where: { id: previous.id }, data: { replacedAt: new Date() } });
    }
    const snapshot: PlanSnapshot = {
      today: comparison.today,
      goal: comparison.goal,
      surplusAvailable: comparison.surplus.available,
      option,
    };
    const row = await tx.plan.create({
      data: {
        goalId: comparison.goal.id,
        path: option.path,
        partnerId,
        inputs: prepared.inputs as Prisma.InputJsonValue,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        motorVersion: comparison.motorVersion,
      },
      select: planSelect,
    });
    return { plan: toView(row), previousPath: previous?.path ?? null };
  }

  /** Evento de uso da escolha: só o caminho novo e o anterior, sem valor nem dado pessoal. */
  async trackChoice(path: PlanOption["path"], previousPath: PlanOption["path"] | null) {
    await this.usage.track("plan_chosen", { path, previous: previousPath ?? "none" });
  }

  /**
   * Renda média por mês, pela mesma conta da sobra só com o que entra: os 3 meses antes do atual,
   * corrigidos pelas recorrentes ativas. A renda que começa no mês que vem (o comum logo depois do
   * diagnóstico) conta inteira, e não 11 de 12 meses. Zero quando a pessoa não registrou renda.
   */
  async monthlyIncome(userId: string, today = todayInSaoPaulo()): Promise<MoneyCents> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    return (await this.surplus(spaceId, today.slice(0, 7), ["income"])).available;
  }

  /**
   * Gasto médio por mês, positivo, pela mesma conta só com o que sai (RF-IDE-78). `months` diz de que
   * meses veio a média: vazio quando a pessoa começou neste mês e só as recorrentes entram.
   */
  async monthlyExpense(
    userId: string,
    today = todayInSaoPaulo(),
  ): Promise<{ amount: MoneyCents; months: string[] }> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const { available, months } = await this.surplus(spaceId, today.slice(0, 7), ["expense"]);
    return { amount: cents(available < 0 ? -available : 0), months };
  }

  /** Sobra do mês (M4-02): os 3 meses antes do atual, corrigidos pelas recorrentes ativas. */
  private async surplus(
    spaceId: string,
    month: string,
    kinds: ("income" | "expense")[] = ["income", "expense"],
  ): Promise<MonthlySurplus> {
    const from = addMonthsCivil(`${month}-01`, -3);
    const to = monthRange(addMonthsCivil(`${month}-01`, -1).slice(0, 7)).to;
    const nextMonth = addMonthsCivil(`${month}-01`, 1).slice(0, 7);
    const oneKind = kinds.length === 1;
    const [space, entries, recurrences] = await Promise.all([
      this.prisma.space.findUniqueOrThrow({ where: { id: spaceId }, select: { createdAt: true } }),
      this.prisma.entry.findMany({
        where: {
          spaceId,
          deletedAt: null,
          kind: { in: kinds },
          date: { gte: civilDateToDb(from), lte: civilDateToDb(to) },
        },
        select: {
          kind: true,
          date: true,
          paid: true,
          movements: { select: { accountId: true, amount: true } },
        },
      }),
      this.prisma.recurrence.findMany({
        where: { spaceId, deletedAt: null, pausedAt: null, kind: { in: kinds } },
        select: {
          kind: true,
          amount: true,
          frequency: true,
          interval: true,
          startDate: true,
          endDate: true,
          count: true,
          dayOfMonth: true,
          createdAt: true,
        },
      }),
    ]);
    const motorEntries: Entry[] = entries.map((entry) => ({
      kind: entry.kind,
      date: civil(dbToCivilDate(entry.date)),
      paid: entry.paid,
      movements: entry.movements.map((m) => ({ accountId: m.accountId, amount: cents(m.amount) })),
    }));
    const motorRecurrences: SurplusRecurrence[] = recurrences.map((row) => {
      const start = dbToCivilDate(row.startDate);
      const startsNext = oneKind && start.slice(0, 7) === nextMonth;
      const rule: RecurrenceRule = {
        frequency: row.frequency,
        interval: row.interval,
        startDate: civil(startsNext ? addMonthsCivil(start, -1) : start),
        ...(row.endDate ? { endDate: civil(dbToCivilDate(row.endDate)) } : {}),
        ...(row.count !== null ? { count: row.count } : {}),
        ...(row.dayOfMonth !== null ? { dayOfMonth: row.dayOfMonth } : {}),
      };
      return {
        rule,
        amount: cents(row.kind === "expense" ? -row.amount : row.amount),
        // Pela regra do M2-07, a recorrente gera a partir do mês em que foi criada.
        generatedFrom: civil(firstOfMonth(todayInSaoPaulo(row.createdAt))),
      };
    });
    return monthlySurplus({
      entries: motorEntries,
      month,
      trackingSince: civil(todayInSaoPaulo(space.createdAt)),
      recurrences: motorRecurrences,
    });
  }

  /** As taxas que valem hoje de cada parceiro ativo para o tipo do bem: a de maior `validFrom` até hoje. */
  private async currentTerms(kind: GoalKind, today: string): Promise<TermsRow[]> {
    const rows = await this.prisma.partnerTerms.findMany({
      where: {
        assetKind: kind,
        validFrom: { lte: civilDateToDb(today) },
        partner: { archivedAt: null },
      },
      orderBy: [{ partnerId: "asc" }, { validFrom: "desc" }],
      select: {
        partnerId: true,
        validFrom: true,
        maxMonths: true,
        commissionRate: true,
        adminFeeRate: true,
        reserveFundRate: true,
        monthlyRate: true,
        upfrontFees: true,
        monthlyFees: true,
        iofRate: true,
        partner: { select: { id: true, name: true, kind: true, fictitious: true } },
      },
    });
    const seen = new Set<string>();
    return rows.filter((row) => !seen.has(row.partnerId) && seen.add(row.partnerId));
  }
}

/** As opções de um parceiro: consórcio (sem e com lance) ou financiamento (Price e SAC). */
function partnerOptions(
  row: TermsRow,
  price: MoneyCents,
  saved: MoneyCents,
  input: CompareInput,
): PlanOption[] {
  const termMonths = Math.min(input.termMonths ?? row.maxMonths, row.maxMonths);
  const partner: OptionPartner = {
    id: row.partner.id,
    name: row.partner.name,
    fictitious: row.partner.fictitious,
  };
  const base: OptionAssumptions = {
    ...noAssumptions,
    termMonths,
    termLimited: input.termMonths !== undefined && input.termMonths > row.maxMonths,
    validFrom: dbToCivilDate(row.validFrom),
  };
  const rate = points(row.commissionRate);

  if (row.partner.kind === "consortium") {
    const assumptions: OptionAssumptions = {
      ...base,
      adminFeeRate: points(row.adminFeeRate ?? 0),
      reserveFundRate: points(row.reserveFundRate ?? 0),
    };
    // A carta é o valor do bem; a comissão é sobre a carta.
    const commission = { rate, amount: share(price, rate) };
    return comparePaths({
      assetPrice: price,
      savedAmount: saved,
      consortium: {
        plan: {
          creditAmount: price,
          termMonths,
          adminFeeRate: assumptions.adminFeeRate!,
          reserveFundRate: assumptions.reserveFundRate!,
        },
        ...(input.bid
          ? {
              bid: {
                ...input.bid,
                ownFunds: cents(input.bid.ownFunds),
                embedded: cents(input.bid.embedded),
              },
            }
          : {}),
      },
    }).map((option) => withExtras(option, partner, commission, assumptions));
  }

  const downPayment = cents(input.downPayment ?? saved);
  const assumptions: OptionAssumptions = {
    ...base,
    monthlyRate: points(row.monthlyRate ?? 0),
    upfrontFees: cents(row.upfrontFees ?? 0n),
    monthlyFees: cents(row.monthlyFees ?? 0n),
    iofRate: points(row.iofRate ?? 0),
    downPayment,
  };
  // A comissão é sobre o valor financiado.
  const financed = cents(Math.max(price - downPayment, 0));
  const commission = { rate, amount: share(financed, rate) };
  return comparePaths({
    assetPrice: price,
    savedAmount: saved,
    financing: {
      monthlyRate: assumptions.monthlyRate!,
      months: termMonths,
      downPayment,
      costs: {
        upfrontFees: assumptions.upfrontFees!,
        monthlyFees: assumptions.monthlyFees!,
        iofRate: assumptions.iofRate!,
      },
    },
  }).map((option) => withExtras(option, partner, commission, assumptions));
}

function withExtras(
  option: PathOption,
  partner: OptionPartner | null,
  commission: OptionCommission | null,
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

/** Parte em pontos-base de um valor, arredondada para baixo (a comissão nunca passa do contrato). */
function share(amount: MoneyCents, rate: BasisPoints): MoneyCents {
  return cents((BigInt(amount) * BigInt(rate)) / 10_000n);
}

/** O motor recusa premissa impossível com RangeError e mensagem em português: vira 400 para a pessoa. */
function run(fn: () => void): void {
  try {
    fn();
  } catch (error) {
    if (error instanceof RangeError) throw PlanErrors.invalidAssumptions(error.message);
    throw error;
  }
}

function toView(row: PlanRow): PlanView {
  const snapshot = row.snapshot as unknown as PlanSnapshot;
  return {
    id: row.id,
    path: row.path,
    chosenAt: row.chosenAt.toISOString(),
    motorVersion: row.motorVersion,
    inputs: row.inputs as CompareInput,
    today: snapshot.today,
    goal: snapshot.goal,
    surplusAvailable: snapshot.surplusAvailable,
    option: snapshot.option,
  };
}
