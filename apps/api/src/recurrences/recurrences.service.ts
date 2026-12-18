import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { occurrencesBetween, splitRecurrence, subscriptionTotals } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema, recurrenceRuleSchema } from "@rumo/tipos";
import type { CivilDate, RecurrenceRule } from "@rumo/tipos";
import type { z } from "zod";

import {
  addDaysCivil,
  addMonthsCivil,
  civilDateToDb,
  dbToCivilDate,
  firstOfMonth,
  todayInSaoPaulo,
} from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { EntriesService } from "../entries/entries.service";
import type { Tx } from "../entries/entries.service";
import { SchedulerService } from "../scheduler/scheduler.service";
import { RecurrenceErrors } from "./recurrences.errors";
import type { RecurrenceView, SubscriptionList } from "./recurrences.schemas";

/** Até quantos meses à frente os lançamentos ficam gerados (RNF-DAD-08). */
export const HORIZON_MONTHS = 3;
/** De quanto em quanto tempo o agendador confere se falta gerar (6 h). */
const EVERY_MS = 6 * 60 * 60 * 1000;
export const GENERATE_JOB = "recurrences.generate";

export interface NewRecurrence {
  kind: "income" | "expense";
  amount: number;
  accountId: string;
  categoryId?: string;
  description?: string;
  isSubscription?: boolean;
  frequency: "weekly" | "monthly" | "yearly";
  interval?: number;
  startDate: string;
  endDate?: string;
  count?: number;
  /**
   * Dia de referência do mês, para quem cria pelo código (o diagnóstico). Começar em 30/04 com dia 31
   * faz maio voltar para 31. A rota `POST /v1/recurrences` não recebe: lá vale o dia da primeira data.
   */
  dayOfMonth?: number;
}

export interface RecurrenceChanges {
  version: number;
  from: string;
  amount?: number;
  accountId?: string;
  categoryId?: string | null;
  description?: string | null;
  isSubscription?: boolean;
}

type RecurrenceRow = {
  id: string;
  spaceId: string;
  kind: string;
  accountId: string;
  categoryId: string | null;
  amount: bigint;
  description: string | null;
  isSubscription: boolean;
  frequency: "weekly" | "monthly" | "yearly";
  interval: number;
  startDate: Date;
  endDate: Date | null;
  count: number | null;
  dayOfMonth: number | null;
  generatedUntil: Date | null;
  pausedAt: Date | null;
  deletedAt: Date | null;
  version: number;
};

/**
 * Contas recorrentes (RF-LAN-06, RNF-DAD-08). Guarda a regra e o modelo; os lançamentos ficam gerados até
 * `HORIZON_MONTHS` meses à frente, todos "a pagar". O agendador (RNF-DAD-13) completa o horizonte.
 *
 * - "Só esta": a pessoa edita o lançamento gerado (`PATCH /v1/entries/:id`).
 * - "Esta e as próximas": `updateFuture` divide a regra (função do Oman) e troca os lançamentos que ainda
 *   não foram pagos nem mexidos. Pago ou editado à mão fica como está.
 * - Parar: `stop` encerra a regra e tira os lançamentos futuros que ainda não foram pagos nem mexidos.
 *
 * Os lançamentos gerados não contam como "lançamento à mão" no evento de uso (seção 8).
 */
@Injectable()
export class RecurrencesService implements OnModuleInit {
  private readonly logger = new Logger(RecurrencesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entries: EntriesService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({
      name: GENERATE_JOB,
      everyMs: EVERY_MS,
      run: () => this.generateAll(),
    });
  }

  async list(userId: string, today = todayInSaoPaulo()): Promise<{ items: RecurrenceView[] }> {
    const spaceId = await this.entries.spaceOf(userId);
    const rows = await this.prisma.recurrence.findMany({
      where: { spaceId, deletedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    // Trecho que já acabou (por exemplo, a parte antiga de um "esta e as próximas") sai da lista.
    const items = rows.map((row) => toView(row, today)).filter((v) => v.nextOccurrence !== null);
    return { items };
  }

  /**
   * Assinaturas (M3-27, RF-ASS-01): os gastos recorrentes marcados que ainda têm próxima data, com o
   * quanto custam nos próximos 12 meses e por mês, pelo `subscriptionTotals` do motor.
   */
  async subscriptions(userId: string, today = todayInSaoPaulo()): Promise<SubscriptionList> {
    const spaceId = await this.entries.spaceOf(userId);
    const rows = await this.prisma.recurrence.findMany({
      where: { spaceId, deletedAt: null, isSubscription: true, kind: "expense" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    const live = rows.filter((row) => toView(row, today).nextOccurrence !== null);
    const totals = subscriptionTotals(
      live.map((row) => ({
        rule: ruleOf(row),
        amount: moneyCentsSchema.parse(Number(row.amount)),
      })),
      civilDateSchema.parse(today),
    );
    return {
      from: totals.from,
      to: totals.to,
      monthlyTotal: totals.monthly,
      yearlyTotal: totals.yearly,
      items: live.map((row, index) => ({
        ...toView(row, today),
        yearlyAmount: totals.items[index]!.yearly,
        monthlyAmount: totals.items[index]!.monthly,
      })),
    };
  }

  /**
   * Marca ou desmarca a assinatura (M3-27). É uma marca da regra inteira, então não divide a recorrência
   * ("esta e as próximas") nem mexe nos lançamentos. Só gasto.
   */
  async markSubscription(
    userId: string,
    id: string,
    input: { version: number; isSubscription: boolean },
    today = todayInSaoPaulo(),
  ): Promise<RecurrenceView> {
    const spaceId = await this.entries.spaceOf(userId);
    return this.prisma.$transaction((tx) =>
      this.markSubscriptionInTx(tx, spaceId, userId, id, input, today),
    );
  }

  /** O mesmo, dentro de uma transação aberta (a resposta "é assinatura" do M3-28 usa). */
  async markSubscriptionInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    id: string,
    input: { version: number; isSubscription: boolean },
    today = todayInSaoPaulo(),
  ): Promise<RecurrenceView> {
    const current = await this.lockLive(tx, spaceId, id);
    if (current.version !== input.version) throw RecurrenceErrors.versionConflict();
    if (current.kind !== "expense") throw RecurrenceErrors.notAnExpense();
    if (current.isSubscription === input.isSubscription) return toView(current, today);
    const updated = await tx.recurrence.update({
      where: { id },
      data: { isSubscription: input.isSubscription, version: { increment: 1 } },
    });
    await this.audit(tx, spaceId, userId, id, "update", {
      isSubscription: [current.isSubscription, input.isSubscription],
    });
    return toView(updated, today);
  }

  /** Recorrências de gasto que ainda têm próxima data. A detecção de assinaturas (M3-28) compara com elas. */
  async liveExpensesInTx(
    db: Tx,
    spaceId: string,
    today = todayInSaoPaulo(),
  ): Promise<RecurrenceView[]> {
    const rows = await db.recurrence.findMany({
      where: { spaceId, deletedAt: null, kind: "expense" },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => toView(row, today)).filter((v) => v.nextOccurrence !== null);
  }

  async createInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    input: NewRecurrence,
    today = todayInSaoPaulo(),
  ): Promise<RecurrenceView> {
    const rule = parseRule({
      frequency: input.frequency,
      interval: input.interval ?? 1,
      startDate: input.startDate,
      ...(input.endDate ? { endDate: input.endDate } : {}),
      ...(input.count ? { count: input.count } : {}),
      ...(input.dayOfMonth !== undefined ? { dayOfMonth: input.dayOfMonth } : {}),
    });
    await this.entries.checkTemplate(tx, spaceId, input);
    const row = await tx.recurrence.create({
      data: {
        spaceId,
        kind: input.kind,
        accountId: input.accountId,
        categoryId: input.categoryId ?? null,
        amount: BigInt(input.amount),
        description: input.description ?? null,
        isSubscription: input.isSubscription ?? false,
        ...ruleColumns(rule),
      },
    });
    await this.audit(tx, spaceId, userId, row.id, "create", {});
    // Da primeira data deste mês em diante: quem cadastra o aluguel do dia 5 no dia 15 vê o deste mês.
    const from = maxDate(rule.startDate, firstOfMonth(today));
    const generated = await this.generate(tx, row, today, { from });
    return toView(generated, today);
  }

  async updateFuture(
    userId: string,
    id: string,
    changes: RecurrenceChanges,
    today = todayInSaoPaulo(),
  ): Promise<RecurrenceView> {
    const spaceId = await this.entries.spaceOf(userId);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockLive(tx, spaceId, id);
      // A linha está travada: dá para conferir a versão antes de tudo (RNF-DAD-09).
      if (current.version !== changes.version) throw RecurrenceErrors.versionConflict();
      let split: ReturnType<typeof splitRecurrence>;
      try {
        split = splitRecurrence(ruleOf(current), civil(changes.from));
      } catch {
        throw RecurrenceErrors.notAnOccurrence();
      }

      const template = {
        kind: current.kind as "income" | "expense",
        amount: changes.amount ?? Number(current.amount),
        accountId: changes.accountId ?? current.accountId,
        categoryId: changes.categoryId === undefined ? current.categoryId : changes.categoryId,
        description: changes.description === undefined ? current.description : changes.description,
        isSubscription: changes.isSubscription ?? current.isSubscription,
      };
      await this.entries.checkTemplate(tx, spaceId, template);

      // A regra antiga acaba antes de `from`; se `from` é a primeira data, ela some.
      const { count } = await tx.recurrence.updateMany({
        where: { id, spaceId, version: changes.version, deletedAt: null },
        data: split.before
          ? { ...ruleColumns(split.before), version: { increment: 1 } }
          : { deletedAt: new Date(), version: { increment: 1 } },
      });
      if (count === 0) throw RecurrenceErrors.versionConflict();

      await this.removePending(tx, id, changes.from);
      const kept = await tx.entry.findMany({
        where: { recurrenceId: id, occurrenceDate: { gte: civilDateToDb(changes.from) } },
        select: { occurrenceDate: true },
      });

      const next = await tx.recurrence.create({
        data: {
          spaceId,
          kind: template.kind,
          accountId: template.accountId,
          categoryId: template.categoryId,
          amount: BigInt(template.amount),
          description: template.description,
          isSubscription: template.isSubscription,
          ...ruleColumns(split.after),
        },
      });
      await this.audit(tx, spaceId, userId, id, "update", {
        from: changes.from,
        replacedBy: next.id,
      });
      await this.audit(tx, spaceId, userId, next.id, "create", { replaces: id });
      // Datas que a regra antiga ainda tem (pagas ou mexidas à mão) não ganham um segundo lançamento.
      const generated = await this.generate(tx, next, today, {
        from: changes.from,
        skip: new Set(kept.map((e) => dbToCivilDate(e.occurrenceDate!))),
      });
      return toView(generated, today);
    });
  }

  async stop(userId: string, id: string, today = todayInSaoPaulo()): Promise<void> {
    const spaceId = await this.entries.spaceOf(userId);
    await this.prisma.$transaction(async (tx) => {
      await this.lockLive(tx, spaceId, id);
      await tx.recurrence.update({
        where: { id },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
      await this.removePending(tx, id, today);
      await this.audit(tx, spaceId, userId, id, "delete", {});
    });
  }

  /**
   * Tarefa do agendador: completa o horizonte de toda recorrência ativa. Cada uma numa transação, com a
   * linha travada (`SKIP LOCKED`): duas instâncias rodando juntas não geram em dobro nem se esperam.
   * Uma recorrência com erro vai para o log e não impede as dos outros.
   */
  async generateAll(today = todayInSaoPaulo()): Promise<number> {
    const horizon = civilDateToDb(addMonthsCivil(today, HORIZON_MONTHS));
    const due = await this.prisma.recurrence.findMany({
      where: {
        deletedAt: null,
        pausedAt: null,
        OR: [{ generatedUntil: null }, { generatedUntil: { lt: horizon } }],
      },
      select: { id: true },
    });
    let touched = 0;
    for (const { id } of due) {
      try {
        if (await this.generateOne(id, today)) touched++;
      } catch {
        // Só o id (um uuid, não é dado de pessoa) e sem a pilha (RNF-SEG-39). A próxima rodada tenta de novo.
        this.logger.error(`Não foi possível gerar a recorrência agendada ${id}.`);
      }
    }
    return touched;
  }

  private async generateOne(id: string, today: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM recurrences WHERE id = ${id}::uuid AND deleted_at IS NULL
          AND paused_at IS NULL
        FOR UPDATE SKIP LOCKED`;
      if (locked.length === 0) return false;
      const row = await tx.recurrence.findUniqueOrThrow({ where: { id } });
      await this.generate(tx, row, today);
      return true;
    });
  }

  /** Gera de `from` (ou do dia seguinte ao último gerado) até o horizonte. */
  private async generate(
    tx: Tx,
    row: RecurrenceRow,
    today: string,
    options: { from?: string; skip?: Set<string> } = {},
  ): Promise<RecurrenceRow> {
    const until = addMonthsCivil(today, HORIZON_MONTHS);
    const from =
      options.from ??
      (row.generatedUntil
        ? addDaysCivil(dbToCivilDate(row.generatedUntil), 1)
        : maxDate(dbToCivilDate(row.startDate), firstOfMonth(today)));
    const account = await tx.account.findUniqueOrThrow({
      where: { id: row.accountId },
      select: { archivedAt: true },
    });
    // Conta arquivada: a recorrência fica parada até a pessoa desarquivar ou mudar a conta.
    if (account.archivedAt || from > until) return row;

    const dates = occurrencesBetween(ruleOf(row), civil(from), civil(until)).filter(
      (d) => !options.skip?.has(d),
    );
    await this.entries.generateInTx(
      tx,
      row.spaceId,
      {
        recurrenceId: row.id,
        kind: row.kind as "income" | "expense",
        amount: Number(row.amount),
        accountId: row.accountId,
        categoryId: row.categoryId,
        description: row.description,
      },
      dates,
    );
    return tx.recurrence.update({
      where: { id: row.id },
      data: { generatedUntil: civilDateToDb(until) },
    });
  }

  /** Lançamentos gerados a partir de `from` que a pessoa ainda não pagou nem mexeu. */
  private async removePending(tx: Tx, recurrenceId: string, from: string) {
    await tx.entry.deleteMany({
      where: {
        recurrenceId,
        occurrenceDate: { gte: civilDateToDb(from) },
        paid: false,
        version: 1,
        deletedAt: null,
      },
    });
  }

  private async lockLive(tx: Tx, spaceId: string, id: string): Promise<RecurrenceRow> {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM recurrences
      WHERE id = ${id}::uuid AND space_id = ${spaceId}::uuid AND deleted_at IS NULL
      FOR UPDATE`;
    if (locked.length === 0) throw RecurrenceErrors.notFound();
    return tx.recurrence.findUniqueOrThrow({ where: { id } });
  }

  private audit(
    tx: Tx,
    spaceId: string,
    actorUserId: string,
    entityId: string,
    action: "create" | "update" | "delete",
    changes: Record<string, unknown>,
  ) {
    return tx.auditLog.create({
      data: {
        spaceId,
        actorUserId,
        entityType: "recurrence",
        entityId,
        action,
        changes: changes as object,
      },
    });
  }
}

/** Data civil (AAAA-MM-DD) no tipo do `@rumo/tipos`. As datas daqui já vêm conferidas. */
const civil = (date: string): CivilDate => civilDateSchema.parse(date);

function parseRule(input: z.input<typeof recurrenceRuleSchema>): RecurrenceRule {
  const result = recurrenceRuleSchema.safeParse(input);
  if (!result.success) throw RecurrenceErrors.invalidRule();
  return result.data;
}

function ruleOf(row: RecurrenceRow): RecurrenceRule {
  return {
    frequency: row.frequency,
    interval: row.interval,
    startDate: civil(dbToCivilDate(row.startDate)),
    ...(row.endDate ? { endDate: civil(dbToCivilDate(row.endDate)) } : {}),
    ...(row.count !== null ? { count: row.count } : {}),
    ...(row.dayOfMonth !== null ? { dayOfMonth: row.dayOfMonth } : {}),
  };
}

function ruleColumns(rule: RecurrenceRule) {
  return {
    frequency: rule.frequency,
    interval: rule.interval,
    startDate: civilDateToDb(rule.startDate),
    endDate: rule.endDate ? civilDateToDb(rule.endDate) : null,
    count: rule.count ?? null,
    dayOfMonth: rule.dayOfMonth ?? null,
  };
}

const maxDate = (a: string, b: string) => (a > b ? a : b);

function toView(row: RecurrenceRow, today: string): RecurrenceView {
  // Uma semana a mais que um ano cobre qualquer regra (a mais espaçada é anual).
  const next = occurrencesBetween(
    ruleOf(row),
    civil(today),
    civil(addDaysCivil(addMonthsCivil(today, 12), 7)),
  );
  return {
    id: row.id,
    kind: row.kind as "income" | "expense",
    amount: Number(row.amount),
    accountId: row.accountId,
    categoryId: row.categoryId,
    description: row.description,
    isSubscription: row.isSubscription,
    frequency: row.frequency,
    interval: row.interval,
    startDate: dbToCivilDate(row.startDate),
    endDate: row.endDate ? dbToCivilDate(row.endDate) : null,
    count: row.count,
    nextOccurrence: next[0] ?? null,
    version: row.version,
  };
}
