import { Injectable } from "@nestjs/common";
import {
  categoryBudgetStatus,
  freeToSpend,
  monthRange,
  suggestBudget,
  suggestionMonths,
} from "@rumo/motor";
import type { CategorizedExpense, CategoryBudgetStatus, FreeToSpend } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, Entry, MoneyCents } from "@rumo/tipos";

import { UsageEventsService } from "../analytics/usage-events.service";
import {
  addDaysCivil,
  addMonthsCivil,
  civilDateToDb,
  dbToCivilDate,
  todayInSaoPaulo,
} from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { SpacesService } from "../spaces/spaces.service";
import { BudgetErrors } from "./budgets.errors";

export interface BudgetCategoryView extends CategoryBudgetStatus {
  categoryId: string;
  name: string;
}

export interface BudgetView {
  month: string;
  /** Falso enquanto a pessoa não salvou nem copiou o orçamento do mês. */
  exists: boolean;
  /** Para o próximo PUT; nulo sem orçamento salvo. */
  version: number | null;
  /** Quanto ainda pode gastar no mês e por dia (RF-ORC-01). */
  free: FreeToSpend;
  /** Cada limite com o gasto do mês, em ordem alfabética (RF-ORC-03). */
  categories: BudgetCategoryView[];
}

export interface BudgetSuggestionView {
  month: string;
  monthsUsed: number;
  /** Média por categoria principal, do maior para o menor (RF-ORC-05). */
  categories: { categoryId: string; name: string; amount: MoneyCents }[];
}

export interface SaveBudgetInput {
  version?: number;
  reserve?: number;
  limits: { categoryId: string; amount: number }[];
}

const cents = (value: bigint | number): MoneyCents => moneyCentsSchema.parse(Number(value));
const civil = (date: string): CivilDate => civilDateSchema.parse(date);
const previousMonth = (month: string) => addMonthsCivil(`${month}-01`, -1).slice(0, 7);
const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * Orçamento do mês (M3-02): limites por categoria, valor livre, copiar o mês anterior e sugestão.
 * As contas são do motor (M3-01). Usa a data do lançamento, não a do caixa (RNF-DAD-06), e conta o
 * que já foi pago e o que está a pagar. Toda busca filtra pelo espaço da pessoa.
 */
@Injectable()
export class BudgetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly usage: UsageEventsService,
  ) {}

  async get(userId: string, month: string, today = todayInSaoPaulo()): Promise<BudgetView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    return this.view(spaceId, month, today);
  }

  async save(userId: string, month: string, input: SaveBudgetInput): Promise<BudgetView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    await this.assertExpenseCategories(
      spaceId,
      input.limits.map((limit) => limit.categoryId),
    );
    const limits = input.limits.map((limit) => ({
      categoryId: limit.categoryId,
      amount: BigInt(limit.amount),
    }));

    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.budget.findUnique({
          where: { spaceId_month: { spaceId, month } },
          select: { id: true },
        });
        if (!current) {
          if (input.version !== undefined) throw BudgetErrors.versionConflict();
          await tx.budget.create({
            data: {
              spaceId,
              month,
              reserve: BigInt(input.reserve ?? 0),
              limits: { create: limits },
            },
          });
          return;
        }
        // Só grava se ninguém mudou o orçamento desde que a pessoa abriu a tela (RNF-DAD-09).
        if (input.version === undefined) throw BudgetErrors.versionConflict();
        const { count } = await tx.budget.updateMany({
          where: { id: current.id, version: input.version },
          data: {
            reserve: input.reserve === undefined ? undefined : BigInt(input.reserve),
            version: { increment: 1 },
          },
        });
        if (count === 0) throw BudgetErrors.versionConflict();
        await tx.budgetLimit.deleteMany({ where: { budgetId: current.id } });
        await tx.budgetLimit.createMany({
          data: limits.map((limit) => ({ ...limit, budgetId: current.id })),
        });
      });
    } catch (error) {
      // Dois aparelhos criando o mesmo mês ao mesmo tempo: o segundo recarrega.
      if (isUniqueViolation(error)) throw BudgetErrors.versionConflict();
      throw error;
    }

    await this.usage.track("budget_saved", { limits: limits.length, copied: false });
    return this.view(spaceId, month, todayInSaoPaulo());
  }

  /** Copia limites e valor guardado do mês anterior para um mês ainda sem orçamento (RF-ORC-04). */
  async copyPrevious(userId: string, month: string): Promise<BudgetView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    let copied = 0;
    try {
      await this.prisma.$transaction(async (tx) => {
        const source = await tx.budget.findUnique({
          where: { spaceId_month: { spaceId, month: previousMonth(month) } },
          select: { reserve: true, limits: { select: { categoryId: true, amount: true } } },
        });
        if (!source) throw BudgetErrors.nothingToCopy();
        const exists = await tx.budget.findUnique({
          where: { spaceId_month: { spaceId, month } },
          select: { id: true },
        });
        if (exists) throw BudgetErrors.alreadyExists();
        await tx.budget.create({
          data: {
            spaceId,
            month,
            reserve: source.reserve,
            limits: {
              create: source.limits.map((l) => ({ categoryId: l.categoryId, amount: l.amount })),
            },
          },
        });
        copied = source.limits.length;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw BudgetErrors.alreadyExists();
      throw error;
    }

    await this.usage.track("budget_saved", { limits: copied, copied: true });
    return this.view(spaceId, month, todayInSaoPaulo());
  }

  /**
   * Média dos 3 meses anteriores por categoria principal: o gasto da subcategoria conta na principal,
   * para a lista ser curta. Meses antes do primeiro lançamento da pessoa ficam de fora da média.
   */
  async suggestion(userId: string, month: string): Promise<BudgetSuggestionView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const { from } = monthRange(month);
    const [lines, categories, first] = await Promise.all([
      this.prisma.entryCategory.findMany({
        where: {
          entry: {
            spaceId,
            deletedAt: null,
            kind: "expense",
            date: {
              gte: civilDateToDb(addMonthsCivil(from, -suggestionMonths)),
              lte: civilDateToDb(addDaysCivil(from, -1)),
            },
          },
        },
        select: { categoryId: true, amount: true, entry: { select: { date: true } } },
      }),
      this.prisma.category.findMany({
        where: { spaceId },
        select: { id: true, parentId: true, name: true },
      }),
      this.prisma.entry.findFirst({
        where: { spaceId, deletedAt: null, kind: { in: ["income", "expense"] } },
        orderBy: { date: "asc" },
        select: { date: true },
      }),
    ]);

    const byId = new Map(categories.map((c) => [c.id, c]));
    const expenses: CategorizedExpense[] = lines.map((line) => ({
      date: civil(dbToCivilDate(line.entry.date)),
      amount: cents(line.amount),
      categoryId: byId.get(line.categoryId)?.parentId ?? line.categoryId,
    }));
    const result = suggestBudget(
      expenses,
      month,
      first ? { trackingSince: civil(dbToCivilDate(first.date)) } : {},
    );
    return {
      month,
      monthsUsed: result.monthsUsed,
      categories: result.categories.flatMap((c) =>
        c.categoryId === null
          ? []
          : [
              {
                categoryId: c.categoryId,
                name: byId.get(c.categoryId)?.name ?? "",
                amount: c.amount,
              },
            ],
      ),
    };
  }

  private async view(spaceId: string, month: string, today: string): Promise<BudgetView> {
    const { from, to } = monthRange(month);
    const [budget, entries, spent] = await Promise.all([
      this.prisma.budget.findUnique({
        where: { spaceId_month: { spaceId, month } },
        select: {
          version: true,
          reserve: true,
          limits: {
            select: { categoryId: true, amount: true, category: { select: { name: true } } },
          },
        },
      }),
      this.monthEntries(spaceId, from, to),
      this.spentByCategory(spaceId, from, to),
    ]);

    // Mês passado conta como o último dia; mês futuro, como o primeiro.
    const day = today < from ? from : today > to ? to : today;
    const free = freeToSpend(entries, civil(day), { reserve: cents(budget?.reserve ?? 0n) });
    const categories = (budget?.limits ?? [])
      .map((limit) => ({
        categoryId: limit.categoryId,
        name: limit.category.name,
        ...categoryBudgetStatus(cents(limit.amount), cents(spent.get(limit.categoryId) ?? 0n)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    return { month, exists: budget !== null, version: budget?.version ?? null, free, categories };
  }

  /** Entradas e gastos do mês no formato do motor. Transferência e ajuste não entram no valor livre. */
  private async monthEntries(spaceId: string, from: string, to: string): Promise<Entry[]> {
    const rows = await this.prisma.entry.findMany({
      where: {
        spaceId,
        deletedAt: null,
        kind: { in: ["income", "expense"] },
        date: { gte: civilDateToDb(from), lte: civilDateToDb(to) },
      },
      select: {
        kind: true,
        date: true,
        paid: true,
        movements: { select: { accountId: true, amount: true } },
      },
    });
    return rows.map((row) => ({
      kind: row.kind,
      date: civil(dbToCivilDate(row.date)),
      paid: row.paid,
      movements: row.movements.map((m) => ({ accountId: m.accountId, amount: cents(m.amount) })),
    }));
  }

  /** Gasto do mês por categoria. O da subcategoria soma também na principal. */
  private async spentByCategory(
    spaceId: string,
    from: string,
    to: string,
  ): Promise<Map<string, bigint>> {
    const [sums, categories] = await Promise.all([
      this.prisma.entryCategory.groupBy({
        by: ["categoryId"],
        where: {
          entry: {
            spaceId,
            deletedAt: null,
            kind: "expense",
            date: { gte: civilDateToDb(from), lte: civilDateToDb(to) },
          },
        },
        _sum: { amount: true },
      }),
      this.prisma.category.findMany({ where: { spaceId }, select: { id: true, parentId: true } }),
    ]);
    const parentOf = new Map(categories.map((c) => [c.id, c.parentId]));
    const spent = new Map<string, bigint>();
    const add = (id: string, amount: bigint) => spent.set(id, (spent.get(id) ?? 0n) + amount);
    for (const sum of sums) {
      const amount = sum._sum.amount ?? 0n;
      add(sum.categoryId, amount);
      const parent = parentOf.get(sum.categoryId);
      if (parent) add(parent, amount);
    }
    return spent;
  }

  /** Categoria de outra pessoa conta como "não existe": nunca dizemos que o id é de alguém. */
  private async assertExpenseCategories(spaceId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const found = await this.prisma.category.findMany({
      where: { spaceId, id: { in: ids } },
      select: { kind: true },
    });
    if (found.length !== ids.length) throw BudgetErrors.categoryNotFound();
    if (found.some((c) => c.kind !== "expense")) throw BudgetErrors.notExpenseCategory();
  }
}
