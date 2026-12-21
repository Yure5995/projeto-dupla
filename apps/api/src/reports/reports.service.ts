import { Injectable } from "@nestjs/common";
import { monthRange, monthlyReport, reportMonths } from "@rumo/motor";
import type { MonthTotals, ReportLine } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate, MoneyCents } from "@rumo/tipos";

import { addMonthsCivil, civilDateToDb, dbToCivilDate } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";
import { ReportErrors } from "./reports.errors";

/** Filtros dos relatórios (RF-REL-06). Lista vazia é "sem esse filtro". */
export interface ReportFilter {
  accountIds: string[];
  cardIds: string[];
  categoryIds: string[];
  tagIds: string[];
}

/** Categoria como a tela mostra: `null` nos dois é o gasto sem categoria. */
interface CategoryRef {
  categoryId: string | null;
  name: string | null;
}

export interface ReportView {
  month: string;
  /** Os filtros que valeram, já sem repetição, para a tela mostrar o que está aplicado. */
  filters: ReportFilter;
  /** Gastos por categoria principal, do maior para o menor; as partes somam 10.000 (RF-REL-01). */
  byCategory: {
    total: MoneyCents;
    categories: (CategoryRef & { amount: MoneyCents; share: BasisPoints })[];
  };
  /** Os 12 meses que terminam no mês, do mais antigo para o mais novo (RF-REL-02). */
  last12Months: MonthTotals[];
  /** O mês contra a média dos anteriores, por categoria principal (RF-REL-03). */
  comparison: {
    /** Quantos meses entraram na média (até 3). */
    monthsUsed: number;
    categories: (CategoryRef & {
      current: MoneyCents;
      average: MoneyCents;
      difference: MoneyCents;
      /** Pontos-base com sinal; `null` quando a média é zero (categoria nova no mês). */
      change: number | null;
    })[];
  };
  /** Maiores gastos do mês, por lançamento inteiro (RF-REL-04). */
  biggest: {
    entryId: string;
    date: CivilDate;
    description: string | null;
    amount: MoneyCents;
    /** Categorias principais do lançamento, da que levou mais para a que levou menos. */
    categories: CategoryRef[];
  }[];
}

const cents = (value: bigint): MoneyCents => moneyCentsSchema.parse(Number(value));
const civil = (date: string): CivilDate => civilDateSchema.parse(date);

/**
 * Relatórios do mês (M3-24). As contas são do motor (M3-23); aqui a API busca as linhas por categoria,
 * aplica os filtros (RF-REL-06) e põe os nomes. Mesmas regras do orçamento: data do lançamento (não a
 * do caixa, RNF-DAD-06), pago ou a pagar, sem transferência e ajuste, e a subcategoria conta na
 * principal. Toda busca filtra pelo espaço da pessoa.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  async monthly(userId: string, month: string, filter: ReportFilter): Promise<ReportView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    await this.assertFilter(spaceId, filter);

    // 12 meses para o gráfico; os 3 da média da comparação já estão dentro deles.
    const { from: monthStart, to } = monthRange(month);
    const from = addMonthsCivil(monthStart, -(reportMonths - 1));
    const moneyAccounts = [...filter.accountIds, ...filter.cardIds];

    const [entries, categories, first] = await Promise.all([
      this.prisma.entry.findMany({
        where: {
          spaceId,
          deletedAt: null,
          kind: { in: ["income", "expense"] },
          date: { gte: civilDateToDb(from), lte: civilDateToDb(to) },
          ...(moneyAccounts.length > 0
            ? { movements: { some: { accountId: { in: moneyAccounts } } } }
            : {}),
          ...(filter.tagIds.length > 0 ? { tags: { some: { tagId: { in: filter.tagIds } } } } : {}),
        },
        select: {
          id: true,
          kind: true,
          date: true,
          description: true,
          movements: { select: { amount: true } },
          categories: { select: { categoryId: true, amount: true }, orderBy: { id: "asc" } },
        },
      }),
      this.prisma.category.findMany({
        where: { spaceId },
        select: { id: true, parentId: true, name: true },
      }),
      // A média da comparação começa quando a pessoa começou a usar o app, com ou sem filtro.
      this.prisma.entry.findFirst({
        where: { spaceId, deletedAt: null, kind: { in: ["income", "expense"] } },
        orderBy: { date: "asc" },
        select: { date: true },
      }),
    ]);

    const byId = new Map(categories.map((c) => [c.id, c]));
    const main = (id: string) => byId.get(id)?.parentId ?? id;
    // Filtrar por uma categoria principal leva junto as subcategorias dela.
    const wanted = new Set(filter.categoryIds);
    const passes = (id: string | null) =>
      wanted.size === 0 || (id !== null && (wanted.has(id) || wanted.has(main(id))));

    const lines: ReportLine[] = [];
    const descriptions = new Map<string, string | null>();
    for (const entry of entries) {
      if (entry.kind !== "income" && entry.kind !== "expense") continue;
      const date = civil(dbToCivilDate(entry.date));
      const total = entry.movements.reduce((sum, m) => sum + m.amount, 0n);
      const amount = total < 0n ? -total : total;
      const parts: { categoryId: string | null; amount: bigint }[] =
        entry.categories.length > 0 ? entry.categories : [{ categoryId: null, amount }];
      for (const part of parts) {
        // Num lançamento dividido, o filtro por categoria conta só a parte da categoria filtrada.
        if (!passes(part.categoryId)) continue;
        lines.push({
          entryId: entry.id,
          kind: entry.kind,
          date,
          amount: cents(part.amount),
          categoryId: part.categoryId === null ? null : main(part.categoryId),
        });
      }
      descriptions.set(entry.id, entry.description);
    }

    const report = monthlyReport(
      lines,
      month,
      first ? { trackingSince: civil(dbToCivilDate(first.date)) } : {},
    );
    const ref = (categoryId: string | null): CategoryRef => ({
      categoryId,
      name: categoryId === null ? null : (byId.get(categoryId)?.name ?? null),
    });

    return {
      month,
      filters: filter,
      byCategory: {
        total: report.byCategory.total,
        categories: report.byCategory.categories.map((c) => ({
          ...ref(c.categoryId),
          amount: c.amount,
          share: c.share,
        })),
      },
      last12Months: report.last12Months,
      comparison: {
        monthsUsed: report.comparison.monthsUsed,
        categories: report.comparison.categories.map((c) => ({
          ...ref(c.categoryId),
          current: c.current,
          average: c.average,
          difference: c.difference,
          change: c.change,
        })),
      },
      biggest: report.biggest.map((b) => ({
        entryId: b.entryId,
        date: b.date,
        description: descriptions.get(b.entryId) ?? null,
        amount: b.amount,
        categories: b.categoryIds.map(ref),
      })),
    };
  }

  /**
   * Todo id dos filtros tem que ser da pessoa. Conta tem que ser conta, e cartão tem que ser cartão.
   * Arquivada vale: o relatório olha o passado (RF-CTA-05).
   */
  private async assertFilter(spaceId: string, filter: ReportFilter): Promise<void> {
    const accountIds = [...filter.accountIds, ...filter.cardIds];
    const [accounts, categories, tags] = await Promise.all([
      accountIds.length > 0
        ? this.prisma.account.findMany({
            where: { spaceId, id: { in: accountIds } },
            select: { id: true, kind: true },
          })
        : [],
      filter.categoryIds.length > 0
        ? this.prisma.category.count({ where: { spaceId, id: { in: filter.categoryIds } } })
        : 0,
      filter.tagIds.length > 0
        ? this.prisma.tag.count({ where: { spaceId, id: { in: filter.tagIds } } })
        : 0,
    ]);

    const kindOf = new Map(accounts.map((a) => [a.id, a.kind]));
    if (filter.accountIds.some((id) => !kindOf.has(id) || kindOf.get(id) === "credit_card"))
      throw ReportErrors.accountNotFound();
    if (filter.cardIds.some((id) => kindOf.get(id) !== "credit_card"))
      throw ReportErrors.cardNotFound();
    if (categories !== filter.categoryIds.length) throw ReportErrors.categoryNotFound();
    if (tags !== filter.tagIds.length) throw ReportErrors.tagNotFound();
  }
}
