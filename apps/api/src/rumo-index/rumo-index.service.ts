import { Injectable } from "@nestjs/common";
import { rumoIndex, rumoIndexDays } from "@rumo/motor";
import type { RumoIndex, RumoIndexBill } from "@rumo/motor";
import { civilDateSchema } from "@rumo/tipos";
import type { CivilDate } from "@rumo/tipos";

import { BudgetsService } from "../budgets/budgets.service";
import { CashFlowService } from "../cash-flow/cash-flow.service";
import { addDaysCivil, civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { GoalsService } from "../goals/goals.service";
import { SpacesService } from "../spaces/spaces.service";

export type RumoIndexView = RumoIndex & {
  /** Dia usado na conta, em São Paulo. */
  today: string;
};

const civil = (date: string): CivilDate => civilDateSchema.parse(date);

/**
 * Índice Rumo na API (M6-09, RF-IND-01): junta os dados reais da pessoa e passa para o `rumoIndex`
 * do motor (M6-08). A nota é calculada a cada pedido e não é guardada. Toda busca filtra pelo espaço
 * de quem está logado (RNF-SEG-13); os números de orçamento, previsão e meta vêm dos serviços dessas
 * áreas, para o Índice nunca discordar das telas delas.
 *
 * De onde vem cada dado:
 * - Desde quando usa: o primeiro gasto ou entrada lançado pela pessoa (o dia em São Paulo em que foi
 *   criado, não a data da compra), contando os que estão na lixeira.
 * - Dias com lançamento: dias em que a pessoa criou um gasto ou entrada. Não contam os que o agendador
 *   gerou (recorrência) nem as parcelas depois da primeira, que nascem junto com a compra.
 * - Contas a pagar: gastos com vencimento fora do cartão (os mesmos do calendário, M3-09). O dia em que
 *   foi paga é a data de caixa do movimento, a mesma que o calendário mostra como "pago em".
 * - Orçamento: os limites do mês de hoje (M3-02). Previsão: os próximos 30 dias (M3-06). Meta: M4-09.
 */
@Injectable()
export class RumoIndexService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly budgets: BudgetsService,
    private readonly cashFlow: CashFlowService,
    private readonly goals: GoalsService,
  ) {}

  async get(userId: string, today = todayInSaoPaulo()): Promise<RumoIndexView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const from = addDaysCivil(today, -(rumoIndexDays - 1));
    // Uma busca depois da outra: a previsão abre uma transação própria, e misturar consultas em
    // paralelo com ela na mesma conexão (como no banco dos testes) dá erro.
    const trackingSince = await this.trackingSince(spaceId);
    const entryDays = await this.entryDays(spaceId, from);
    const bills = await this.bills(spaceId, from, today);
    const budget = await this.budgets.get(userId, today.slice(0, 7), today);
    const forecast = await this.cashFlow.forecast(userId, undefined, today);
    const goal = await this.goals.get(userId, today);
    const index = rumoIndex({
      today: civil(today),
      trackingSince,
      entryDays,
      budgets: budget.categories,
      bills,
      forecast: forecast.accountIds.length === 0 ? null : forecast,
      goal: goal?.progress ?? null,
    });
    return { today, ...index };
  }

  /** Gastos e entradas que a pessoa lançou (à mão, pelo "+", pela importação ou pelo cartão). */
  private personEntries(spaceId: string) {
    return {
      spaceId,
      kind: { in: ["income" as const, "expense" as const] },
      recurrenceId: null,
      OR: [{ installmentNumber: null }, { installmentNumber: 1 }],
    };
  }

  private async trackingSince(spaceId: string): Promise<CivilDate | null> {
    const first = await this.prisma.entry.findFirst({
      where: this.personEntries(spaceId),
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    return first ? civil(todayInSaoPaulo(first.createdAt)) : null;
  }

  private async entryDays(spaceId: string, from: string): Promise<CivilDate[]> {
    // Um dia antes, para pegar quem lançou de madrugada em São Paulo (o banco guarda em UTC).
    const since = civilDateToDb(addDaysCivil(from, -1));
    const rows = await this.prisma.entry.findMany({
      where: { ...this.personEntries(spaceId), createdAt: { gte: since } },
      select: { createdAt: true },
    });
    return [...new Set(rows.map((row) => todayInSaoPaulo(row.createdAt)))]
      .filter((day) => day >= from)
      .map(civil);
  }

  private async bills(spaceId: string, from: string, today: string): Promise<RumoIndexBill[]> {
    const rows = await this.prisma.entry.findMany({
      where: {
        spaceId,
        kind: "expense",
        deletedAt: null,
        dueOn: { gte: civilDateToDb(from), lt: civilDateToDb(today) },
        movements: {
          some: { invoiceId: null, account: { spaceId, kind: { not: "credit_card" } } },
        },
      },
      select: { dueOn: true, paid: true, movements: { select: { cashDate: true }, take: 1 } },
    });
    return rows.map((row) => ({
      dueOn: civil(dbToCivilDate(row.dueOn!)),
      paidOn: row.paid && row.movements[0] ? civil(dbToCivilDate(row.movements[0].cashDate)) : null,
    }));
  }
}
