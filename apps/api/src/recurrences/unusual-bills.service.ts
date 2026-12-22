import { Injectable } from "@nestjs/common";
import { unusualBill, unusualBillHistoryMonths } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";

import { addMonthsCivil, civilDateToDb, firstOfMonth } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { EntriesService } from "../entries/entries.service";

export interface UnusualBillView {
  entryId: string;
  recurrenceId: string;
  /** Descrição da conta; sem ela, a categoria. `null` quando não tem nenhuma das duas. */
  name: string | null;
  amount: MoneyCents;
  average: MoneyCents;
  /** Quanto passou da média, em pontos-base: 4.500 = 45%. */
  above: number;
  /** Quantas contas anteriores entraram na média. */
  bills: number;
}

/**
 * Contas do mês muito acima da média delas mesmas (RF-IDE-19). Só gasto que se repete todo mês. As regras
 * (quantos meses, quanto é "muito acima") ficam no `unusualBill` do motor.
 *
 * - Na média entram só contas pagas: o valor gerado e nunca pago é um palpite.
 * - A conta do mês entra quando a pessoa já pagou ou mexeu nela, pelo mesmo motivo.
 * - "Esta e as próximas" começa outra recorrência: a pessoa já sabe do valor novo, e a média recomeça.
 */
@Injectable()
export class UnusualBillsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entries: EntriesService,
  ) {}

  /** Da que mais passou da média para a que menos passou. */
  async list(userId: string, today: string): Promise<UnusualBillView[]> {
    const spaceId = await this.entries.spaceOf(userId);
    const month = firstOfMonth(today);
    const rows = await this.prisma.entry.findMany({
      where: {
        spaceId,
        deletedAt: null,
        kind: "expense",
        recurrence: { frequency: "monthly", interval: 1 },
        occurrenceDate: {
          gte: civilDateToDb(addMonthsCivil(month, -unusualBillHistoryMonths)),
          lt: civilDateToDb(addMonthsCivil(month, 1)),
        },
        OR: [{ paid: true }, { version: { gt: 1 } }],
      },
      select: {
        id: true,
        recurrenceId: true,
        occurrenceDate: true,
        description: true,
        paid: true,
        movements: { select: { amount: true } },
        categories: { select: { category: { select: { name: true } } } },
      },
      orderBy: [{ occurrenceDate: "asc" }, { id: "asc" }],
    });

    const monthStart = civilDateToDb(month);
    const amountOf = (row: (typeof rows)[number]) =>
      moneyCentsSchema.parse(
        Math.abs(Number(row.movements.reduce((total, m) => total + m.amount, 0n))),
      );
    const history = new Map<string, MoneyCents[]>();
    for (const row of rows) {
      if (row.occurrenceDate! >= monthStart || !row.paid) continue;
      const known = history.get(row.recurrenceId!);
      if (known) known.push(amountOf(row));
      else history.set(row.recurrenceId!, [amountOf(row)]);
    }

    const found: UnusualBillView[] = [];
    for (const row of rows) {
      if (row.occurrenceDate! < monthStart) continue;
      const previous = history.get(row.recurrenceId!) ?? [];
      const amount = amountOf(row);
      const unusual = unusualBill(amount, previous);
      if (!unusual) continue;
      found.push({
        entryId: row.id,
        recurrenceId: row.recurrenceId!,
        name: row.description ?? row.categories[0]?.category.name ?? null,
        amount,
        average: unusual.average,
        above: unusual.above,
        bills: previous.length,
      });
    }
    return found.sort((a, b) => b.above - a.above || a.entryId.localeCompare(b.entryId));
  }
}
