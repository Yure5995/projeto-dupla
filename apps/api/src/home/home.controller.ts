import { Controller, Get } from "@nestjs/common";
import { monthRange, monthSummary } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";

import { AccountsService } from "../accounts/accounts.service";
import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { addDaysCivil, civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";

/** Quantos dias à frente o Início mostra nas próximas contas (as atrasadas aparecem sempre). */
const UPCOMING_DAYS = 7;
/** No máximo quantas contas o Início lista; o resto fica no calendário. */
const UPCOMING_LIMIT = 5;

export interface UpcomingBill {
  id: string;
  kind: "income" | "expense";
  description: string | null;
  /** Vencimento; sem vencimento, a data do lançamento. */
  dueOn: string;
  /** Centavos, sempre positivo. */
  amount: number;
  overdue: boolean;
}

@Controller("home")
export class HomeController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  @Get("summary")
  async summary(@CurrentAuth() auth: AuthContext) {
    const spaceId = await this.spaces.personalSpaceId(auth.userId);
    const today = todayInSaoPaulo();
    const month = today.slice(0, 7);
    const { from, to } = monthRange(month);
    const [accounts, entries, debts, upcoming] = await Promise.all([
      this.accounts.list(auth.userId, false),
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
      this.upcoming(spaceId, today),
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
    return {
      ...summary,
      balance: accounts.total,
      /** Dívidas sem saldo informado: ficam fora de `owed`, e a tela avisa. */
      debtsWithoutBalance: debts.length - balances.length,
      upcoming,
    };
  }

  /**
   * Próximas contas (M3-13): a pagar e a receber até 7 dias à frente, mais as atrasadas, do vencimento
   * mais antigo para o mais novo. Compra no cartão fica de fora: entra pela fatura.
   */
  private async upcoming(spaceId: string, today: string): Promise<UpcomingBill[]> {
    const until = civilDateToDb(addDaysCivil(today, UPCOMING_DAYS));
    const rows = await this.prisma.entry.findMany({
      where: {
        spaceId,
        deletedAt: null,
        paid: false,
        kind: { in: ["income", "expense"] },
        movements: { every: { invoiceId: null } },
        OR: [{ dueOn: { lte: until } }, { dueOn: null, date: { lte: until } }],
      },
      select: {
        id: true,
        kind: true,
        description: true,
        date: true,
        dueOn: true,
        movements: { select: { amount: true } },
      },
    });
    return rows
      .map((row) => {
        const dueOn = dbToCivilDate(row.dueOn ?? row.date);
        const amount = row.movements.reduce((sum, m) => sum + Math.abs(Number(m.amount)), 0);
        return {
          id: row.id,
          kind: row.kind as UpcomingBill["kind"],
          description: row.description,
          dueOn,
          amount,
          overdue: dueOn < today,
        };
      })
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id))
      .slice(0, UPCOMING_LIMIT);
  }
}
