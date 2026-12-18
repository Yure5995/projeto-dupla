import { Injectable } from "@nestjs/common";
import { goalProgress, maxGoalMonths } from "@rumo/motor";
import type { GoalProgress } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";

import { UsageEventsService } from "../analytics/usage-events.service";
import {
  addMonthsCivil,
  civilDateToDb,
  dbToCivilDate,
  todayInSaoPaulo,
} from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { SpacesService } from "../spaces/spaces.service";
import { GoalErrors } from "./goals.errors";

type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];
type Db = Pick<PrismaService, "goal" | "goalContribution">;

export type GoalKind = "car" | "motorcycle" | "real_estate";

/** Limite de aportes por meta: um por mês durante 50 anos cabe com folga. */
export const MAX_CONTRIBUTIONS_PER_GOAL = 2000;

export interface GoalView {
  id: string;
  kind: GoalKind;
  /** Valor do bem, em centavos. */
  target: MoneyCents;
  /** O que já estava guardado quando a pessoa criou a meta. */
  initial: MoneyCents;
  /** Prazo desejado, AAAA-MM. */
  desiredMonth: string;
  version: number;
  /** Dia usado na conta do progresso, em São Paulo. */
  today: string;
  /** Conta do motor (M4-08): quanto juntou, quanto falta, ritmo, mês previsto e situação. */
  progress: GoalProgress;
}

export interface ContributionView {
  id: string;
  date: string;
  amount: MoneyCents;
}

export interface NewGoal {
  kind: GoalKind;
  target: number;
  initial?: number;
  desiredMonth: string;
}

export interface GoalChanges {
  version: number;
  kind?: GoalKind;
  target?: number;
  initial?: number;
  desiredMonth?: string;
}

type GoalRow = {
  id: string;
  kind: GoalKind;
  target: bigint;
  initial: bigint;
  desiredMonth: string;
  version: number;
};

const cents = (value: bigint | number): MoneyCents => moneyCentsSchema.parse(Number(value));
const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
const goalSelect = {
  id: true,
  kind: true,
  target: true,
  initial: true,
  desiredMonth: true,
  version: true,
} as const;

/**
 * Meta principal do espaço (M4-09, RF-MET-01 a 03): uma só por espaço, com os aportes e o progresso.
 * O aporte é separado dos lançamentos: não mexe no saldo das contas nem no retrato do mês, para não
 * contar duas vezes. Toda busca filtra pelo espaço da pessoa (RNF-SEG-13).
 */
@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly usage: UsageEventsService,
  ) {}

  spaceOf(userId: string): Promise<string> {
    return this.spaces.personalSpaceId(userId);
  }

  /** A meta com o progresso de hoje, ou null se a pessoa ainda não criou. */
  async get(userId: string, today = todayInSaoPaulo()): Promise<GoalView | null> {
    const spaceId = await this.spaceOf(userId);
    const row = await this.prisma.goal.findUnique({ where: { spaceId }, select: goalSelect });
    return row ? this.view(this.prisma, row, today) : null;
  }

  async create(userId: string, input: NewGoal, today = todayInSaoPaulo()): Promise<GoalView> {
    checkMonth(input.desiredMonth, today);
    const spaceId = await this.spaceOf(userId);
    let row: GoalRow;
    try {
      row = await this.prisma.goal.create({
        data: {
          spaceId,
          kind: input.kind,
          target: BigInt(input.target),
          initial: BigInt(input.initial ?? 0),
          desiredMonth: input.desiredMonth,
        },
        select: goalSelect,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw GoalErrors.alreadyExists();
      throw error;
    }
    // Só o tipo e o prazo em meses: nenhum valor nem dado pessoal (RNF-PRI).
    await this.usage.track("goal_created", {
      kind: input.kind,
      months: monthsUntil(input.desiredMonth, today),
    });
    return this.view(this.prisma, row, today);
  }

  async update(userId: string, input: GoalChanges, today = todayInSaoPaulo()): Promise<GoalView> {
    const spaceId = await this.spaceOf(userId);
    const current = await this.prisma.goal.findUnique({ where: { spaceId }, select: goalSelect });
    if (!current) throw GoalErrors.notFound();
    // Prazo que já passou pode continuar como está (a meta fica atrasada), mas não dá para escolher um.
    if (input.desiredMonth !== undefined && input.desiredMonth !== current.desiredMonth)
      checkMonth(input.desiredMonth, today);
    // Só grava se ninguém mudou a meta desde que a pessoa abriu a tela (RNF-DAD-09).
    const { count } = await this.prisma.goal.updateMany({
      where: { id: current.id, version: input.version },
      data: {
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.target !== undefined ? { target: BigInt(input.target) } : {}),
        ...(input.initial !== undefined ? { initial: BigInt(input.initial) } : {}),
        ...(input.desiredMonth !== undefined ? { desiredMonth: input.desiredMonth } : {}),
        version: { increment: 1 },
      },
    });
    if (count === 0) throw GoalErrors.versionConflict();
    const row = await this.prisma.goal.findUniqueOrThrow({
      where: { id: current.id },
      select: goalSelect,
    });
    return this.view(this.prisma, row, today);
  }

  /** Apaga a meta e os aportes dela. */
  async remove(userId: string): Promise<void> {
    const spaceId = await this.spaceOf(userId);
    const { count } = await this.prisma.goal.deleteMany({ where: { spaceId } });
    if (count === 0) throw GoalErrors.notFound();
  }

  /** Aportes do mais novo para o mais velho. */
  async listContributions(userId: string): Promise<ContributionView[]> {
    const spaceId = await this.spaceOf(userId);
    const goal = await this.prisma.goal.findUnique({ where: { spaceId }, select: { id: true } });
    if (!goal) throw GoalErrors.notFound();
    const rows = await this.prisma.goalContribution.findMany({
      where: { goalId: goal.id },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      select: { id: true, date: true, amount: true },
    });
    return rows.map(toContribution);
  }

  /** Registra o aporte e devolve a meta com o progresso novo. Roda dentro da chave de idempotência. */
  async addContributionInTx(
    tx: Tx,
    spaceId: string,
    input: { date: string; amount: number },
    today = todayInSaoPaulo(),
  ): Promise<{ contribution: ContributionView; goal: GoalView }> {
    if (input.date > today) throw GoalErrors.futureDate();
    // Trava a meta: dois aportes ao mesmo tempo não passam juntos do limite.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM goals WHERE space_id = ${spaceId}::uuid FOR UPDATE`;
    const goalId = locked[0]?.id;
    if (!goalId) throw GoalErrors.notFound();
    const count = await tx.goalContribution.count({ where: { goalId } });
    if (count >= MAX_CONTRIBUTIONS_PER_GOAL) throw GoalErrors.tooManyContributions();
    const row = await tx.goalContribution.create({
      data: { goalId, date: civilDateToDb(input.date), amount: BigInt(input.amount) },
      select: { id: true, date: true, amount: true },
    });
    const goal = await tx.goal.findUniqueOrThrow({ where: { id: goalId }, select: goalSelect });
    return { contribution: toContribution(row), goal: await this.view(tx, goal, today) };
  }

  /** Apaga um aporte lançado por engano. */
  async removeContribution(userId: string, id: string): Promise<void> {
    const spaceId = await this.spaceOf(userId);
    const { count } = await this.prisma.goalContribution.deleteMany({
      where: { id, goal: { spaceId } },
    });
    if (count === 0) throw GoalErrors.contributionNotFound();
  }

  private async view(db: Db, row: GoalRow, today: string): Promise<GoalView> {
    const contributions = await db.goalContribution.findMany({
      where: { goalId: row.id },
      select: { date: true, amount: true },
    });
    const progress = goalProgress({
      target: cents(row.target),
      initial: cents(row.initial),
      contributions: contributions.map((c) => ({
        date: civilDateSchema.parse(dbToCivilDate(c.date)),
        amount: cents(c.amount),
      })),
      today: civilDateSchema.parse(today),
      desiredMonth: row.desiredMonth,
    });
    return {
      id: row.id,
      kind: row.kind,
      target: cents(row.target),
      initial: cents(row.initial),
      desiredMonth: row.desiredMonth,
      version: row.version,
      today,
      progress,
    };
  }
}

/** Prazo a partir do mês de hoje e até 50 anos (o mesmo limite da previsão do motor). */
function checkMonth(month: string, today: string): void {
  if (month < today.slice(0, 7)) throw GoalErrors.monthInPast();
  if (month > addMonthsCivil(`${today.slice(0, 7)}-01`, maxGoalMonths).slice(0, 7))
    throw GoalErrors.monthTooFar();
}

/** Meses do mês de hoje até o mês desejado (0 = este mês). */
function monthsUntil(month: string, today: string): number {
  const [y1, m1] = today.slice(0, 7).split("-").map(Number) as [number, number];
  const [y2, m2] = month.split("-").map(Number) as [number, number];
  return (y2 - y1) * 12 + (m2 - m1);
}

function toContribution(row: { id: string; date: Date; amount: bigint }): ContributionView {
  return { id: row.id, date: dbToCivilDate(row.date), amount: cents(row.amount) };
}
