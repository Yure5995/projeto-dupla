import { Injectable, type OnModuleInit } from "@nestjs/common";
import { formatBRL } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { z } from "zod";

import { AccountsService } from "../../accounts/accounts.service";
import { BudgetsService } from "../../budgets/budgets.service";
import { CashFlowService } from "../../cash-flow/cash-flow.service";
import { todayInSaoPaulo } from "../../common/civil-date";
import { DebtsService } from "../../debts/debts.service";
import { MonthSummaryService } from "../../home/month-summary.service";
import { PlansService } from "../../plans/plans.service";
import { type AiTool, AiToolbox } from "./ai-toolbox";
import { AI_TOOLS_TEXTS as T } from "./ai-tools.texts";

// Ferramentas de leitura do assistente (M5-03, RF-IA-01 e 03). Cada uma devolve números que o motor já
// calculou, sempre do espaço da pessoa da sessão (os serviços acham o espaço pelo id da pessoa). Nunca vão
// o extrato, a descrição livre de lançamento ou dívida, a observação nem o nome que a pessoa deu à conta:
// só o tipo da conta e o nome da categoria, como pede a D-18 (#193). Todo valor vai em centavos e já
// escrito em reais, para a IA só repetir, sem fazer conta.

/** Valor em centavos e o mesmo valor escrito em reais ("R$ 1.234,56"). */
export interface Money {
  cents: number;
  brl: string;
}

export const money = (cents: number): Money => ({
  cents,
  brl: formatBRL(moneyCentsSchema.parse(cents)),
});

const percentFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
/** Pontos-base (10.000 = 100%) escritos como "85,5%". */
export const percent = (basisPoints: number): string =>
  `${percentFormat.format(basisPoints / 100)}%`;

const Month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .optional()
  .describe(T.monthArg);
const MonthArgs = z.strictObject({ month: Month });
const NoArgs = z.strictObject({});
const CashFlowArgs = z.strictObject({
  days: z.int().min(1).max(90).optional().describe(T.daysArg),
});

const thisMonth = () => todayInSaoPaulo().slice(0, 7);

@Injectable()
export class ReadTools implements OnModuleInit {
  constructor(
    private readonly toolbox: AiToolbox,
    private readonly months: MonthSummaryService,
    private readonly accounts: AccountsService,
    private readonly budgets: BudgetsService,
    private readonly cashFlow: CashFlowService,
    private readonly debts: DebtsService,
    private readonly plans: PlansService,
  ) {}

  onModuleInit(): void {
    this.toolbox.register(...(this.all() as AiTool<never>[]));
  }

  /** As ferramentas de leitura, na ordem em que a IA as vê. */
  all(): AiTool<unknown>[] {
    return [
      this.tool("retrato_do_mes", T.monthSummary, MonthArgs, (userId, args) =>
        this.monthSummary(userId, args.month ?? thisMonth()),
      ),
      this.tool("saldos", T.balances, NoArgs, (userId) => this.balances(userId)),
      this.tool("orcamento", T.budget, MonthArgs, (userId, args) =>
        this.budget(userId, args.month ?? thisMonth()),
      ),
      this.tool("fluxo_de_caixa", T.cashFlow, CashFlowArgs, (userId, args) =>
        this.forecast(userId, args.days ?? 30),
      ),
      this.tool("dividas", T.debts, NoArgs, (userId) => this.debtList(userId)),
      this.tool("plano_escolhido", T.plan, NoArgs, (userId) => this.chosenPlan(userId)),
    ];
  }

  private tool<Args>(
    name: string,
    description: string,
    args: z.ZodType<Args>,
    run: (userId: string, args: Args) => Promise<unknown>,
  ): AiTool<unknown> {
    return { name, description, args, run } as AiTool<unknown>;
  }

  async monthSummary(userId: string, month: string) {
    const summary = await this.months.forUser(userId, month);
    return {
      month,
      from: summary.from,
      to: summary.to,
      income: money(summary.income),
      expense: money(summary.expense),
      surplus: money(summary.surplus),
      owed: money(summary.owed),
      // Dívidas sem saldo informado ficam fora de `owed`, como no Início.
      debtsWithoutBalance: summary.debtsWithoutBalance,
    };
  }

  async balances(userId: string) {
    const { items, total } = await this.accounts.list(userId, false);
    return {
      total: money(total),
      accounts: items.map((account) => ({
        id: account.id,
        kind: account.kind,
        kindLabel: T.accountKinds[account.kind],
        balance: money(account.balance),
      })),
    };
  }

  async budget(userId: string, month: string) {
    const view = await this.budgets.get(userId, month);
    const { free } = view;
    return {
      month: view.month,
      exists: view.exists,
      free: {
        income: money(free.income),
        committed: money(free.committed),
        reserve: money(free.reserve),
        free: money(free.free),
        daysLeft: free.daysLeft,
        perDay: money(free.perDay),
      },
      categories: view.categories.map((category) => ({
        categoryId: category.categoryId,
        name: category.name,
        limit: money(category.limit),
        spent: money(category.spent),
        remaining: money(category.remaining),
        used: percent(category.used),
        level: category.level,
        levelLabel: T.budgetLevels[category.level],
      })),
    };
  }

  async forecast(userId: string, days: number) {
    const view = await this.cashFlow.forecast(userId, days);
    const last = view.days.at(-1);
    return {
      today: view.today,
      days,
      hasCashAccounts: view.accountIds.length > 0,
      opening: money(view.opening),
      firstNegative: view.firstNegative,
      lowest: { date: view.lowest.date, balance: money(view.lowest.balance) },
      closing: last ? { date: last.date, balance: money(last.balance) } : null,
      // Só os dias com movimento: os outros repetem o saldo do dia anterior.
      movements: view.days
        .filter((day) => day.inflow !== 0 || day.outflow !== 0)
        .map((day) => ({
          date: day.date,
          inflow: money(day.inflow),
          outflow: money(day.outflow),
          balance: money(day.balance),
        })),
    };
  }

  async debtList(userId: string) {
    const overview = await this.debts.overview(userId);
    return {
      monthlyIncome: money(overview.monthlyIncome),
      totalMonthlyPayment: money(overview.totalMonthlyPayment),
      totalIncomeShare:
        overview.totalIncomeShare === null ? null : percent(overview.totalIncomeShare),
      mostExpensiveKnownDebtId: overview.mostExpensiveKnownDebtId,
      // Sem a descrição que a pessoa escreveu: costuma ter nome de gente ou de banco (D-18).
      debts: overview.debts.map((debt) => ({
        id: debt.id,
        kind: debt.kind,
        kindLabel: T.debtKinds[debt.kind],
        monthlyPayment: money(debt.monthlyPayment),
        remainingInstallments: debt.remainingInstallments,
        remainingPrincipal:
          debt.remainingPrincipal === null ? null : money(debt.remainingPrincipal),
        monthlyRate: debt.monthlyRate === null ? null : percent(debt.monthlyRate),
        estimatedMonthlyInterest:
          debt.estimatedMonthlyInterest === null ? null : money(debt.estimatedMonthlyInterest),
        incomeShare: debt.incomeShare === null ? null : percent(debt.incomeShare),
      })),
    };
  }

  async chosenPlan(userId: string) {
    const plan = await this.plans.current(userId);
    if (!plan) return { chosen: false };
    const { option, goal } = plan;
    const { assumptions: a } = option;
    const optionalMoney = (cents: number | null) => (cents === null ? null : money(cents));
    const optionalPercent = (points: number | null) => (points === null ? null : percent(points));
    return {
      chosen: true,
      path: plan.path,
      pathLabel: T.pathKinds[plan.path],
      chosenAt: plan.chosenAt,
      // Dia em que a conta foi feita: os números são os daquele dia.
      calculatedOn: plan.today,
      goal: {
        kind: goal.kind,
        kindLabel: T.goalKinds[goal.kind],
        target: money(goal.target),
        saved: money(goal.saved),
        desiredMonth: goal.desiredMonth,
      },
      surplusAvailable: money(plan.surplusAvailable),
      reachable: option.reachable,
      firstPayment: optionalMoney(option.firstPayment),
      lastPayment: optionalMoney(option.lastPayment),
      termMonths: option.termMonths,
      monthsToAsset: option.monthsToAsset,
      lumpSum: optionalMoney(option.lumpSum),
      totalCost: optionalMoney(option.totalCost),
      extraCost: optionalMoney(option.extraCost),
      effectiveRate: option.effectiveRate
        ? {
            monthly: percent(option.effectiveRate.monthly),
            yearly: percent(option.effectiveRate.yearly),
          }
        : null,
      fit: {
        highestPayment: optionalMoney(option.fit.highestPayment),
        fits: option.fit.fits,
        margin: optionalMoney(option.fit.margin),
      },
      // Empresa parceira cadastrada pelo Rumo, não dado da pessoa.
      partner: option.partner
        ? { name: option.partner.name, fictitious: option.partner.fictitious }
        : null,
      commission: option.commission
        ? { rate: percent(option.commission.rate), amount: money(option.commission.amount) }
        : null,
      assumptions: {
        termMonths: a.termMonths,
        termLimited: a.termLimited,
        validFrom: a.validFrom,
        adminFeeRate: optionalPercent(a.adminFeeRate),
        reserveFundRate: optionalPercent(a.reserveFundRate),
        monthlyRate: optionalPercent(a.monthlyRate),
        upfrontFees: optionalMoney(a.upfrontFees),
        monthlyFees: optionalMoney(a.monthlyFees),
        iofRate: optionalPercent(a.iofRate),
        downPayment: optionalMoney(a.downPayment),
      },
    };
  }
}
