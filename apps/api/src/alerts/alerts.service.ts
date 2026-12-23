import { Injectable } from "@nestjs/common";
import type { MoneyCents } from "@rumo/tipos";

import { BudgetsService } from "../budgets/budgets.service";
import { CashFlowService } from "../cash-flow/cash-flow.service";
import { todayInSaoPaulo } from "../common/civil-date";
import { UnusualBillsService } from "../recurrences/unusual-bills.service";
import { ALERT_TEXTS as T } from "./alerts.texts";

/** Saldo previsto negativo nos próximos 30 dias (RF-FLX-02). */
export interface NegativeBalanceAlert {
  kind: "negative_balance";
  level: "danger";
  /** Primeiro dia que termina negativo. */
  date: string;
  /** Saldo no fim desse dia. */
  balance: MoneyCents;
  message: string;
}

/** Limite de categoria do mês em 80% ou mais (RF-ORC-03). */
export interface BudgetAlert {
  kind: "budget_exceeded" | "budget_warning";
  level: "danger" | "warning";
  month: string;
  categoryId: string;
  name: string;
  limit: MoneyCents;
  spent: MoneyCents;
  /** Pontos-base: 10.000 = 100%. */
  used: number;
  message: string;
}

/** Conta do mês muito acima da média dela mesma (RF-IDE-19). */
export interface UnusualBillAlert {
  kind: "unusual_bill";
  level: "warning";
  entryId: string;
  recurrenceId: string;
  name: string | null;
  amount: MoneyCents;
  average: MoneyCents;
  /** Quanto passou da média, em pontos-base: 4.500 = 45%. */
  above: number;
  message: string;
}

export type Alert = NegativeBalanceAlert | BudgetAlert | UnusualBillAlert;

export interface AlertsView {
  today: string;
  /** Do mais grave para o menos grave: saldo negativo, limite estourado, limite em 80%, conta fora do normal. */
  items: Alert[];
}

/**
 * Alertas numa rota só (M3-03), para o Início (M3-13) ler sem conhecer cada área. Não refaz conta:
 * lê o orçamento do mês de hoje (M3-02), a previsão de 30 dias (M3-06) e as contas fora do normal
 * (RF-IDE-19), que já filtram pelo espaço.
 */
@Injectable()
export class AlertsService {
  constructor(
    private readonly budgets: BudgetsService,
    private readonly cashFlow: CashFlowService,
    private readonly unusualBills: UnusualBillsService,
  ) {}

  async list(userId: string, today = todayInSaoPaulo()): Promise<AlertsView> {
    const month = today.slice(0, 7);
    // Um depois do outro: para quem acabou de entrar, o primeiro cria o espaço pessoal.
    const budget = await this.budgets.get(userId, month, today);
    const forecast = await this.cashFlow.forecast(userId, undefined, today);

    const items: Alert[] = [];
    if (forecast.firstNegative) {
      const date = forecast.firstNegative;
      const balance = forecast.days.find((d) => d.date === date)!.balance;
      items.push({
        kind: "negative_balance",
        level: "danger",
        date,
        balance,
        message: T.negativeBalance(date, balance),
      });
    }

    const limits = budget.categories
      .filter((c) => c.level !== "ok")
      .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name, "pt-BR"));
    for (const c of limits) {
      const exceeded = c.level === "exceeded";
      items.push({
        kind: exceeded ? "budget_exceeded" : "budget_warning",
        level: exceeded ? "danger" : "warning",
        month,
        categoryId: c.categoryId,
        name: c.name,
        limit: c.limit,
        spent: c.spent,
        used: c.used,
        message: exceeded
          ? T.budgetExceeded(c.name, c.spent, c.limit)
          : T.budgetWarning(c.name, c.used, c.spent, c.limit),
      });
    }

    for (const { bills, ...bill } of await this.unusualBills.list(userId, today)) {
      items.push({
        kind: "unusual_bill",
        level: "warning",
        ...bill,
        message: T.unusualBill(bill.name, bill.above, bill.amount, bill.average, bills),
      });
    }
    return { today, items };
  }
}
