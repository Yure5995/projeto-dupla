import { Injectable } from "@nestjs/common";
import { cashFlow, defaultForecastDays, occurrencesBetween } from "@rumo/motor";
import type { CashFlow, ForecastInvoice, ForecastRecurrence } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, Entry, MoneyCents, RecurrenceRule } from "@rumo/tipos";

import { CASH_ACCOUNT_KINDS } from "../accounts/accounts.schemas";
import { addDaysCivil, civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";

export interface CashFlowView extends CashFlow {
  today: string;
  /** Contas de dinheiro que entraram na previsão. Sem nenhuma, `days` vem vazio. */
  accountIds: string[];
}

const cents = (value: bigint | number): MoneyCents => moneyCentsSchema.parse(Number(value));
const civil = (date: string): CivilDate => civilDateSchema.parse(date);
const minDate = (a: string, b: string) => (a < b ? a : b);

/**
 * Fluxo de caixa (M3-06): a previsão de saldo do `cashFlow` do motor (M3-05) com os dados da pessoa.
 * Entram as contas de dinheiro não arquivadas (as mesmas do saldo total), os lançamentos a pagar,
 * as datas das recorrências que o agendador ainda não gerou e as faturas de cartão não pagas.
 * O cartão entra só pela fatura, no vencimento: as parcelas futuras já estão nas faturas futuras.
 * Toda busca filtra pelo espaço da pessoa.
 */
@Injectable()
export class CashFlowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  async forecast(
    userId: string,
    days = defaultForecastDays,
    today = todayInSaoPaulo(),
  ): Promise<CashFlowView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const last = addDaysCivil(today, days);

    const accounts = await this.prisma.account.findMany({
      where: { spaceId, kind: { in: [...CASH_ACCOUNT_KINDS] }, archivedAt: null },
      select: { id: true },
    });
    const accountIds = accounts.map((a) => a.id);
    if (accountIds.length === 0) {
      // Sem conta de dinheiro não há saldo para prever. O motor exige ao menos uma.
      return {
        today,
        accountIds,
        opening: cents(0),
        days: [],
        firstNegative: null,
        lowest: { date: civil(today), balance: cents(0) },
      };
    }

    const [opening, pending, recurrences, invoices] = await Promise.all([
      this.openingEntries(spaceId, accountIds, today),
      this.pendingEntries(spaceId, accountIds, last),
      this.recurrences(spaceId, accountIds, today, last),
      this.invoices(spaceId, last),
    ]);

    const result = cashFlow({
      today: civil(today),
      days,
      entries: [...opening, ...pending],
      accountIds,
      recurrences,
      invoices,
    });
    return { today, accountIds, ...result };
  }

  /**
   * Saldo pago de cada conta, somado no banco (a mesma regra do saldo das contas) e passado ao motor
   * como um lançamento pago por conta. Assim não é preciso carregar todo o histórico.
   */
  private async openingEntries(
    spaceId: string,
    accountIds: string[],
    today: string,
  ): Promise<Entry[]> {
    const groups = await this.prisma.movement.groupBy({
      by: ["accountId"],
      where: { accountId: { in: accountIds }, entry: { spaceId, paid: true, deletedAt: null } },
      _sum: { amount: true },
    });
    return groups.flatMap((g) => {
      const amount = g._sum.amount ?? 0n;
      if (amount === 0n) return [];
      return [
        {
          kind: "opening" as const,
          date: civil(today),
          paid: true,
          movements: [{ accountId: g.accountId, amount: cents(amount) }],
        },
      ];
    });
  }

  /**
   * Lançamentos a pagar nas contas de dinheiro até o fim da previsão, inclusive os atrasados (o motor
   * põe os atrasados em hoje). A data que vale é a do vencimento; sem vencimento, a do lançamento.
   */
  private async pendingEntries(
    spaceId: string,
    accountIds: string[],
    last: string,
  ): Promise<Entry[]> {
    const lastDb = civilDateToDb(last);
    const rows = await this.prisma.entry.findMany({
      where: {
        spaceId,
        deletedAt: null,
        paid: false,
        movements: { some: { accountId: { in: accountIds } } },
        OR: [{ dueOn: { lte: lastDb } }, { dueOn: null, date: { lte: lastDb } }],
      },
      select: {
        kind: true,
        date: true,
        dueOn: true,
        movements: { select: { accountId: true, amount: true } },
      },
    });
    return rows.map((row) => ({
      kind: row.kind,
      date: civil(dbToCivilDate(row.dueOn ?? row.date)),
      paid: false,
      movements: row.movements.map((m) => ({ accountId: m.accountId, amount: cents(m.amount) })),
    }));
  }

  /**
   * Recorrências ativas das contas de dinheiro. O agendador já gerou os lançamentos até
   * `generatedUntil` (eles entram em `pendingEntries`, ou já foram pagos ou apagados), então essas
   * datas vão no `skip` e só as datas depois disso entram pela regra.
   */
  private async recurrences(
    spaceId: string,
    accountIds: string[],
    today: string,
    last: string,
  ): Promise<ForecastRecurrence[]> {
    const rows = await this.prisma.recurrence.findMany({
      where: {
        spaceId,
        deletedAt: null,
        pausedAt: null,
        kind: { in: ["income", "expense"] },
        accountId: { in: accountIds },
      },
      select: {
        kind: true,
        amount: true,
        accountId: true,
        frequency: true,
        interval: true,
        startDate: true,
        endDate: true,
        count: true,
        dayOfMonth: true,
        generatedUntil: true,
      },
    });
    return rows.map((row) => {
      const rule: RecurrenceRule = {
        frequency: row.frequency,
        interval: row.interval,
        startDate: civil(dbToCivilDate(row.startDate)),
        ...(row.endDate ? { endDate: civil(dbToCivilDate(row.endDate)) } : {}),
        ...(row.count !== null ? { count: row.count } : {}),
        ...(row.dayOfMonth !== null ? { dayOfMonth: row.dayOfMonth } : {}),
      };
      const generated = row.generatedUntil ? dbToCivilDate(row.generatedUntil) : null;
      const skip =
        generated && generated >= today
          ? occurrencesBetween(rule, civil(today), civil(minDate(generated, last)))
          : [];
      return {
        rule,
        amount: cents(row.kind === "expense" ? -row.amount : row.amount),
        accountId: row.accountId,
        skip,
      };
    });
  }

  /**
   * Faturas não pagas que vencem até o fim da previsão. O que falta pagar é a soma dos movimentos
   * ligados à fatura (compras e parcelas negativas, pagamentos positivos), com o sinal trocado.
   * Fatura com crédito (soma positiva) não tira nada da conta.
   */
  private async invoices(spaceId: string, last: string): Promise<ForecastInvoice[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        card: { spaceId },
        status: { not: "paid" },
        dueOn: { lte: civilDateToDb(last) },
      },
      select: { id: true, dueOn: true },
    });
    if (rows.length === 0) return [];
    const sums = await this.prisma.movement.groupBy({
      by: ["invoiceId"],
      where: { invoiceId: { in: rows.map((r) => r.id) }, entry: { spaceId, deletedAt: null } },
      _sum: { amount: true },
    });
    const owed = new Map(sums.map((s) => [s.invoiceId, -(s._sum.amount ?? 0n)]));
    return rows.flatMap((row) => {
      const amount = owed.get(row.id) ?? 0n;
      if (amount <= 0n) return [];
      return [{ dueDate: civil(dbToCivilDate(row.dueOn)), amount: cents(amount) }];
    });
  }
}
