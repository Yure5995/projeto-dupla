import { Injectable, Logger } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { addMonthsCivil, todayInSaoPaulo } from "../common/civil-date";
import type { Tx } from "../entries/entries.service";
import type { RecurrenceView } from "../recurrences/recurrences.schemas";
import { RecurrencesService } from "../recurrences/recurrences.service";
import type { CompleteDiagnosisDto, DebtView } from "./diagnosis.schemas";

export interface DiagnosisResult {
  recurrences: RecurrenceView[];
  debts: DebtView[];
}

/**
 * Primeira data a partir de hoje que cai no dia `day`. Mês que não tem o dia usa o último dia do mês
 * (31 em abril vira 30/04; 30 em fevereiro vira 28 ou 29), a mesma regra da recorrência (M1-04): o mês
 * não fica sem a conta. Começar hoje ou depois evita lançar "a pagar" a renda ou a conta deste mês que
 * já passou: ela já está no saldo que a pessoa informou.
 */
export function nextDayOfMonth(today: string, day: number): string {
  // `addMonthsCivil` já limita o dia ao último do mês, contando a partir do dia pedido.
  const sameDay = `${today.slice(0, 8)}${String(day).padStart(2, "0")}`;
  const thisMonth = addMonthsCivil(sameDay, 0);
  return thisMonth >= today ? thisMonth : addMonthsCivil(sameDay, 1);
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
            // Guarda o dia pedido: começar em 30/04 não pode virar "todo dia 30" para quem paga no dia 31.
            dayOfMonth: item.dayOfMonth,
          },
          today,
        ),
      );
    }

    const debts: DebtView[] = [];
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
