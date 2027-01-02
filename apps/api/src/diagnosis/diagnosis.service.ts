import { Injectable, Logger } from "@nestjs/common";
import { daysInMonth } from "@rumo/motor";
import type { DiagnosisDebtView } from "@rumo/tipos";

import { UsageEventsService } from "../analytics/usage-events.service";
import { addMonthsCivil, firstOfMonth, todayInSaoPaulo } from "../common/civil-date";
import type { Tx } from "../entries/entries.service";
import type { RecurrenceView } from "../recurrences/recurrences.schemas";
import { RecurrencesService } from "../recurrences/recurrences.service";
import type { CompleteDiagnosisDto } from "./diagnosis.schemas";

export interface DiagnosisResult {
  recurrences: RecurrenceView[];
  debts: DiagnosisDebtView[];
}

/**
 * Primeira data a partir de hoje que cai no dia `day`. No mês que não tem o dia, vale o último dia do
 * mês (31 em abril cai em 30/04), como na regra de recorrência (M1-04). Começar hoje ou depois evita
 * lançar "a pagar" a renda ou a conta deste mês que já passou: ela já está no saldo que a pessoa informou.
 */
export function nextDayOfMonth(today: string, day: number): string {
  const inMonth = (first: string) => {
    const [year, month] = first.split("-").map(Number) as [number, number];
    return `${first.slice(0, 8)}${String(Math.min(day, daysInMonth(year, month))).padStart(2, "0")}`;
  };
  const thisMonth = inMonth(firstOfMonth(today));
  return thisMonth >= today ? thisMonth : inMonth(addMonthsCivil(firstOfMonth(today), 1));
}

/** Diagnóstico, parte 2 (M2-14): converte as respostas em dados do controle (RF-DIA-09). */
@Injectable()
export class DiagnosisService {
  private readonly logger = new Logger(DiagnosisService.name);

  constructor(
    private readonly recurrences: RecurrencesService,
    private readonly usage: UsageEventsService,
  ) {}

  async completeInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    input: CompleteDiagnosisDto,
    today = todayInSaoPaulo(),
  ): Promise<DiagnosisResult> {
    const recurrences: RecurrenceView[] = [];
    const monthly = [
      ...input.incomes.map((item) => ({ ...item, kind: "income" as const })),
      ...input.fixedExpenses.map((item) => ({ ...item, kind: "expense" as const })),
    ];
    for (const item of monthly) {
      recurrences.push(
        await this.recurrences.createInTx(
          tx,
          spaceId,
          userId,
          {
            kind: item.kind,
            amount: item.amount,
            // O schema exige a conta quando há renda ou gasto fixo.
            accountId: input.accountId!,
            ...(item.categoryId ? { categoryId: item.categoryId } : {}),
            ...(item.description ? { description: item.description } : {}),
            frequency: "monthly",
            startDate: nextDayOfMonth(today, item.dayOfMonth),
            dayOfMonth: item.dayOfMonth,
          },
          today,
        ),
      );
    }

    const debts: DiagnosisDebtView[] = [];
    for (const debt of input.debts) {
      const row = await tx.debt.create({
        data: {
          spaceId,
          kind: debt.kind,
          description: debt.description ?? null,
          monthlyPayment: BigInt(debt.monthlyPayment),
          remainingInstallments: debt.remainingInstallments,
          remainingPrincipal:
            debt.remainingPrincipal === null ? null : BigInt(debt.remainingPrincipal),
          monthlyRate: debt.monthlyRate,
        },
      });
      await tx.auditLog.create({
        data: {
          spaceId,
          actorUserId: userId,
          entityType: "debt",
          entityId: row.id,
          action: "create",
        },
      });
      debts.push({
        id: row.id,
        kind: row.kind,
        description: row.description,
        monthlyPayment: Number(row.monthlyPayment),
        remainingInstallments: row.remainingInstallments,
        remainingPrincipal: row.remainingPrincipal === null ? null : Number(row.remainingPrincipal),
        monthlyRate: row.monthlyRate,
        version: row.version,
      });
    }
    return { recurrences, debts };
  }

  /**
   * Métrica "% que conclui o diagnóstico" e tempo de conclusão (RF-DIA-08, seção 8): conta o quê,
   * nunca quem, e nunca valores. Falha na métrica não desfaz o diagnóstico.
   */
  async trackCompleted(input: CompleteDiagnosisDto): Promise<void> {
    await this.usage
      .track("diagnosis_completed", {
        goal: input.goal,
        durationSeconds: input.durationSeconds,
        incomes: input.incomes.length,
        fixedExpenses: input.fixedExpenses.length,
        debts: input.debts.length,
        debtsWithUnknownRate: input.debts.filter((debt) => debt.monthlyRate === null).length,
      })
      .catch(() =>
        this.logger.warn("Não foi possível registrar o evento de diagnóstico concluído."),
      );
  }
}
