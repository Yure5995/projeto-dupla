import { Injectable } from "@nestjs/common";
import { monthRange, monthSummary } from "@rumo/motor";
import type { MonthSummary } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";

import { civilDateToDb, dbToCivilDate } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";

export interface MonthSummaryView extends MonthSummary {
  /** Dívidas sem saldo informado: ficam fora de `owed`, e a tela avisa. */
  debtsWithoutBalance: number;
}

/**
 * Retrato do mês (M2-15) com os dados da pessoa: o `monthSummary` do motor. Usa competência, inclui os
 * gastos ainda a pagar de meses anteriores e, em `owed`, o saldo das dívidas cadastradas (M2-26). Saiu do
 * `HomeController` para o assistente (M5-03) ler o mesmo número que o Início mostra, sem refazer a conta.
 */
@Injectable()
export class MonthSummaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  /** Retrato de um mês (AAAA-MM) do espaço da pessoa. */
  async forUser(userId: string, month: string): Promise<MonthSummaryView> {
    return this.inSpace(await this.spaces.personalSpaceId(userId), month);
  }

  async inSpace(spaceId: string, month: string): Promise<MonthSummaryView> {
    const { from, to } = monthRange(month);
    const [entries, debts] = await Promise.all([
      this.prisma.entry.findMany({
        where: {
          spaceId,
          deletedAt: null,
          kind: { in: ["income", "expense"] },
          date: { lte: civilDateToDb(to) },
          OR: [{ date: { gte: civilDateToDb(from) } }, { kind: "expense", paid: false }],
        },
        select: {
          kind: true,
          date: true,
          paid: true,
          movements: { select: { accountId: true, amount: true } },
        },
      }),
      this.prisma.debt.findMany({
        where: { spaceId, deletedAt: null },
        select: { remainingPrincipal: true },
      }),
    ]);
    // Entram todas as dívidas cadastradas (M2-26), também a de cartão: a compra no cartão é gravada como
    // paga, então a fatura não está em `owed` e nada conta duas vezes.
    const balances = debts.flatMap(({ remainingPrincipal }) =>
      remainingPrincipal === null ? [] : [moneyCentsSchema.parse(Number(remainingPrincipal))],
    );
    const summary = monthSummary(
      entries.map((entry) => ({
        kind: entry.kind,
        date: civilDateSchema.parse(dbToCivilDate(entry.date)),
        paid: entry.paid,
        movements: entry.movements.map((movement) => ({
          accountId: movement.accountId,
          amount: moneyCentsSchema.parse(Number(movement.amount)),
        })),
      })),
      month,
      { debts: balances },
    );
    return { ...summary, debtsWithoutBalance: debts.length - balances.length };
  }
}
