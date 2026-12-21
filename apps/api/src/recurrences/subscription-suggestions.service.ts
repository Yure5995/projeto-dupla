import { Injectable } from "@nestjs/common";
import { detectSubscriptions, subscriptionKey } from "@rumo/motor";
import type { DetectionCharge } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";

import { addDaysCivil, civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { EntriesService } from "../entries/entries.service";
import type { Tx } from "../entries/entries.service";
import { RecurrenceErrors } from "./recurrences.errors";
import type { RecurrenceView, SubscriptionSuggestion } from "./recurrences.schemas";
import { RecurrencesService } from "./recurrences.service";

/** Quantos dias de lançamentos importados a detecção lê: um ano e uma folga, para pegar a anual. */
const LOOKBACK_DAYS = 400;
/** Limite de segurança de lançamentos lidos de uma vez. */
const MAX_CHARGES = 5_000;

/** A versão da recorrência fica só no servidor: a resposta "é" marca a recorrência com ela. */
type Found = { suggestion: SubscriptionSuggestion; recurrenceVersion: number | null };

/**
 * Possíveis assinaturas (M3-28, RF-ASS-02). Olha os gastos que entraram por importação de extrato, o
 * `detectSubscriptions` do motor aponta os que se repetem todo mês ou todo ano, e a pessoa responde:
 *
 * - "É assinatura": vira uma conta recorrente marcada, a partir da próxima data (as cobranças que já
 *   entraram ficam como estão). Se já existe uma conta recorrente de gasto com a mesma descrição, ela só
 *   ganha a marca.
 * - "Não é": a chave vai para `subscription_dismissals` e o Rumo não pergunta de novo.
 *
 * Não pergunta o que já é assinatura nem o que a pessoa já disse que não é.
 */
@Injectable()
export class SubscriptionSuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entries: EntriesService,
    private readonly recurrences: RecurrencesService,
  ) {}

  async list(
    userId: string,
    today = todayInSaoPaulo(),
  ): Promise<{ items: SubscriptionSuggestion[] }> {
    const spaceId = await this.entries.spaceOf(userId);
    const found = await this.find(this.prisma, spaceId, today);
    return { items: found.map((f) => f.suggestion) };
  }

  /** "É assinatura". Confere de novo no servidor: o valor, a data e a conta saem dos lançamentos. */
  async acceptInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    key: string,
    today = todayInSaoPaulo(),
  ): Promise<RecurrenceView> {
    const found = (await this.find(tx, spaceId, today)).find((f) => f.suggestion.key === key);
    if (!found) throw RecurrenceErrors.suggestionNotFound();
    const { suggestion, recurrenceVersion } = found;
    if (suggestion.recurrenceId !== null && recurrenceVersion !== null) {
      return this.recurrences.markSubscriptionInTx(
        tx,
        spaceId,
        userId,
        suggestion.recurrenceId,
        { version: recurrenceVersion, isSubscription: true },
        today,
      );
    }
    return this.recurrences.createInTx(
      tx,
      spaceId,
      userId,
      {
        kind: "expense",
        amount: suggestion.amount,
        accountId: suggestion.accountId,
        ...(suggestion.categoryId !== null ? { categoryId: suggestion.categoryId } : {}),
        description: suggestion.description,
        isSubscription: true,
        frequency: suggestion.frequency,
        startDate: suggestion.nextDate,
      },
      today,
    );
  }

  /** "Não é assinatura". Repetir não dá erro. */
  async dismiss(userId: string, key: string): Promise<void> {
    const spaceId = await this.entries.spaceOf(userId);
    await this.prisma.subscriptionDismissal.createMany({
      data: { spaceId, key },
      skipDuplicates: true,
    });
  }

  private async find(db: Tx, spaceId: string, today: string): Promise<Found[]> {
    const rows = await db.entry.findMany({
      where: {
        spaceId,
        deletedAt: null,
        kind: "expense",
        importedItem: { isNot: null },
        description: { not: null },
        date: {
          gte: civilDateToDb(addDaysCivil(today, -LOOKBACK_DAYS)),
          lte: civilDateToDb(today),
        },
      },
      select: {
        id: true,
        date: true,
        description: true,
        movements: { select: { accountId: true, amount: true } },
        categories: { select: { categoryId: true, category: { select: { hiddenAt: true } } } },
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: MAX_CHARGES,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const charges: DetectionCharge[] = rows.map((row) => ({
      id: row.id,
      date: civilDateSchema.parse(dbToCivilDate(row.date)),
      amount: moneyCentsSchema.parse(
        Math.abs(Number(row.movements.reduce((total, m) => total + m.amount, 0n))),
      ),
      description: row.description!,
    }));
    const detected = detectSubscriptions(charges, civilDateSchema.parse(today));
    if (detected.length === 0) return [];

    const dismissed = new Set(
      (
        await db.subscriptionDismissal.findMany({
          where: { spaceId, key: { in: detected.map((d) => d.key) } },
          select: { key: true },
        })
      ).map((d) => d.key),
    );
    // Conta recorrente de gasto com a mesma descrição: se já é assinatura, nada a perguntar; se não é,
    // a resposta "é" só marca ela, em vez de criar outra.
    const recurrences = new Map<string, RecurrenceView>();
    for (const recurrence of await this.recurrences.liveExpensesInTx(db, spaceId, today)) {
      const key = recurrence.description ? subscriptionKey(recurrence.description) : "";
      if (key === "") continue;
      const known = recurrences.get(key);
      if (!known || (recurrence.isSubscription && !known.isSubscription)) {
        recurrences.set(key, recurrence);
      }
    }

    const result: Found[] = [];
    for (const item of detected) {
      if (dismissed.has(item.key)) continue;
      const recurrence = recurrences.get(item.key);
      if (recurrence?.isSubscription) continue;
      const last = byId.get(item.chargeIds[item.chargeIds.length - 1]!)!;
      // Lançamento dividido em várias categorias não diz qual é "a" categoria; oculta não serve mais.
      const only = last.categories.length === 1 ? last.categories[0] : undefined;
      result.push({
        recurrenceVersion: recurrence?.version ?? null,
        suggestion: {
          key: item.key,
          description: item.description,
          amount: item.amount,
          frequency: item.frequency,
          accountId: last.movements[0]!.accountId,
          categoryId: only && only.category.hiddenAt === null ? only.categoryId : null,
          charges: item.chargeIds.length,
          lastDate: item.lastDate,
          nextDate: item.nextDate,
          recurrenceId: recurrence?.id ?? null,
        },
      });
    }
    return result;
  }
}
