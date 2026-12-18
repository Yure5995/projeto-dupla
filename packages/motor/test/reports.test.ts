import type { CivilDate, MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import {
  biggestExpenses,
  compareToAverage,
  comparisonMonths,
  monthlyReport,
  monthlyTotals,
  spendingByCategory,
} from "../src/index.js";
import type { ReportLine } from "../src/index.js";

// Relatórios do mês (M3-23, RF-REL-01 a 04).

const c = (value: number) => value as MoneyCents;
const d = (value: string) => value as CivilDate;
const spend = (entryId: string, date: string, amount: number, categoryId: string | null) =>
  ({ entryId, kind: "expense", date: d(date), amount: c(amount), categoryId }) satisfies ReportLine;
const earn = (
  entryId: string,
  date: string,
  amount: number,
  categoryId: string | null = "salario",
) =>
  ({ entryId, kind: "income", date: d(date), amount: c(amount), categoryId }) satisfies ReportLine;

/** Setembro a novembro de 2026 com mercado e moradia; em dezembro, o mercado sobe e aparece lazer. */
const lines: ReportLine[] = [
  earn("s9", "2026-09-05", 500_000),
  spend("m9", "2026-09-10", 80_000, "mercado"),
  spend("a9", "2026-09-10", 150_000, "moradia"),
  earn("s10", "2026-10-05", 500_000),
  spend("m10", "2026-10-10", 90_000, "mercado"),
  spend("a10", "2026-10-10", 150_000, "moradia"),
  earn("s11", "2026-11-05", 500_000),
  spend("m11", "2026-11-10", 100_000, "mercado"),
  spend("a11", "2026-11-10", 150_000, "moradia"),
  earn("s12", "2026-12-05", 520_000),
  spend("a12", "2026-12-10", 150_000, "moradia"),
  // Uma compra só, dividida entre mercado e lazer.
  spend("m12", "2026-12-12", 120_000, "mercado"),
  spend("m12", "2026-12-12", 30_000, "lazer"),
  spend("x12", "2026-12-20", 20_000, null),
];

describe("spendingByCategory", () => {
  it("soma o gasto do mês por categoria, do maior para o menor, e as partes somam 100%", () => {
    expect(spendingByCategory(lines, "2026-12")).toEqual({
      month: "2026-12",
      total: 320_000,
      categories: [
        { categoryId: "moradia", amount: 150_000, share: 4_688 },
        { categoryId: "mercado", amount: 120_000, share: 3_750 },
        { categoryId: "lazer", amount: 30_000, share: 937 },
        { categoryId: null, amount: 20_000, share: 625 },
      ],
    });
  });

  it("desconta o estorno e tira a categoria que ficou zerada ou negativa", () => {
    const report = spendingByCategory(
      [
        spend("a", "2026-12-01", 10_000, "mercado"),
        spend("b", "2026-12-02", -4_000, "mercado"),
        spend("c", "2026-12-03", 5_000, "lazer"),
        spend("d", "2026-12-04", -5_000, "lazer"),
        spend("e", "2026-12-05", -1_000, "viagem"),
      ],
      "2026-12",
    );
    expect(report.categories).toEqual([{ categoryId: "mercado", amount: 6_000, share: 10_000 }]);
    expect(report.total).toBe(6_000);
  });

  it("dá a sobra do arredondamento a quem perdeu mais, e desempata pela categoria", () => {
    const report = spendingByCategory(
      [
        spend("a", "2026-12-01", 100, "b"),
        spend("b", "2026-12-01", 100, "a"),
        spend("c", "2026-12-01", 100, "c"),
      ],
      "2026-12",
    );
    expect(report.categories.map((x) => [x.categoryId, x.share])).toEqual([
      ["a", 3_334],
      ["b", 3_333],
      ["c", 3_333],
    ]);
  });

  it("mês sem gasto não tem categoria, e entrada não conta como gasto", () => {
    expect(spendingByCategory([earn("s", "2026-12-05", 100_000)], "2026-12")).toEqual({
      month: "2026-12",
      total: 0,
      categories: [],
    });
  });

  it("recusa mês inválido", () => {
    expect(() => spendingByCategory(lines, "2026-13")).toThrow(RangeError);
  });
});

describe("monthlyTotals", () => {
  it("mostra 12 meses que terminam no mês pedido, com zero onde não houve lançamento", () => {
    const totals = monthlyTotals(lines, "2026-12");
    expect(totals).toHaveLength(12);
    expect(totals[0]).toEqual({ month: "2026-01", income: 0, expense: 0, surplus: 0 });
    expect(totals.at(-2)).toEqual({
      month: "2026-11",
      income: 500_000,
      expense: 250_000,
      surplus: 250_000,
    });
    expect(totals.at(-1)).toEqual({
      month: "2026-12",
      income: 520_000,
      expense: 320_000,
      surplus: 200_000,
    });
  });

  it("atravessa a virada do ano e deixa de fora o que está fora dos 12 meses", () => {
    const totals = monthlyTotals(
      [
        spend("velho", "2025-02-28", 9_999, null),
        spend("jan", "2026-01-15", 30_000, null),
        earn("fev", "2025-03-01", 10_000),
        spend("futuro", "2026-03-01", 1, null),
      ],
      "2026-02",
    );
    expect(totals.map((t) => t.month)).toEqual([
      "2025-03",
      "2025-04",
      "2025-05",
      "2025-06",
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ]);
    expect(totals[0]).toMatchObject({ income: 10_000, expense: 0 });
    expect(totals[10]).toMatchObject({ expense: 30_000, surplus: -30_000 });
    expect(totals[11]).toMatchObject({ income: 0, expense: 0 });
  });

  it("recusa mês inválido", () => {
    expect(() => monthlyTotals(lines, "2026-1")).toThrow(RangeError);
  });
});

describe("compareToAverage", () => {
  it("compara o mês com a média dos 3 anteriores, por categoria", () => {
    expect(comparisonMonths).toBe(3);
    expect(compareToAverage(lines, "2026-12")).toEqual({
      month: "2026-12",
      monthsUsed: 3,
      categories: [
        { categoryId: "moradia", current: 150_000, average: 150_000, difference: 0, change: 0 },
        // Média de R$ 900: gastou R$ 300 a mais, 33,33% acima.
        {
          categoryId: "mercado",
          current: 120_000,
          average: 90_000,
          difference: 30_000,
          change: 3_333,
        },
        { categoryId: "lazer", current: 30_000, average: 0, difference: 30_000, change: null },
        { categoryId: null, current: 20_000, average: 0, difference: 20_000, change: null },
      ],
    });
  });

  it("categoria que sumiu no mês aparece com zero e queda de 100%", () => {
    const report = compareToAverage(lines, "2027-01");
    expect(report.categories).toEqual([
      {
        categoryId: "moradia",
        current: 0,
        average: 150_000,
        difference: -150_000,
        change: -10_000,
      },
      {
        categoryId: "mercado",
        current: 0,
        average: 103_333,
        difference: -103_333,
        change: -10_000,
      },
      { categoryId: "lazer", current: 0, average: 10_000, difference: -10_000, change: -10_000 },
      { categoryId: null, current: 0, average: 6_667, difference: -6_667, change: -10_000 },
    ]);
  });

  it("usa só os meses desde que a pessoa começou", () => {
    const report = compareToAverage(lines, "2026-12", { trackingSince: d("2026-11-03") });
    expect(report.monthsUsed).toBe(1);
    expect(report.categories.find((x) => x.categoryId === "mercado")).toMatchObject({
      average: 100_000,
      change: 2_000,
    });
  });

  it("quem começou neste mês não tem média", () => {
    const report = compareToAverage(lines, "2026-12", { trackingSince: d("2026-12-01") });
    expect(report.monthsUsed).toBe(0);
    expect(report.categories.every((x) => x.average === 0 && x.change === null)).toBe(true);
  });

  it("não conta entrada na comparação", () => {
    const report = compareToAverage([earn("s", "2026-11-05", 1_000)], "2026-12");
    expect(report.categories).toEqual([]);
  });
});

describe("biggestExpenses", () => {
  it("lista os maiores gastos do mês por lançamento, somando as categorias", () => {
    expect(biggestExpenses(lines, "2026-12")).toEqual([
      // Empate em R$ 1.500: o mais recente vem primeiro.
      { entryId: "m12", date: "2026-12-12", amount: 150_000, categoryIds: ["mercado", "lazer"] },
      { entryId: "a12", date: "2026-12-10", amount: 150_000, categoryIds: ["moradia"] },
      { entryId: "x12", date: "2026-12-20", amount: 20_000, categoryIds: [null] },
    ]);
  });

  it("no empate, o mais recente vem primeiro; depois, pelo identificador", () => {
    const top = biggestExpenses(
      [
        spend("b", "2026-12-01", 5_000, "x"),
        spend("a", "2026-12-01", 5_000, "x"),
        spend("c", "2026-12-15", 5_000, "x"),
        spend("d", "2026-12-15", 2_500, "y"),
        spend("d", "2026-12-15", 2_500, "x"),
      ],
      "2026-12",
      10,
    );
    expect(top.map((x) => x.entryId)).toEqual(["c", "d", "a", "b"]);
    expect(top[1]!.categoryIds).toEqual(["x", "y"]);
  });

  it("respeita o limite, desconta estorno e ignora outro mês e entrada", () => {
    const top = biggestExpenses(
      [
        spend("a", "2026-12-01", 10_000, "x"),
        spend("b", "2026-12-02", 8_000, "x"),
        spend("c", "2026-12-03", 6_000, "x"),
        spend("e", "2026-12-04", 3_000, "x"),
        spend("e", "2026-12-04", -3_000, "x"),
        spend("f", "2026-11-30", 99_000, "x"),
        earn("g", "2026-12-05", 99_000),
      ],
      "2026-12",
      2,
    );
    expect(top.map((x) => x.entryId)).toEqual(["a", "b"]);
  });

  it("recusa limite que não é inteiro positivo", () => {
    expect(() => biggestExpenses(lines, "2026-12", 0)).toThrow(RangeError);
    expect(() => biggestExpenses(lines, "2026-12", 1.5)).toThrow(RangeError);
  });
});

describe("monthlyReport", () => {
  it("junta os quatro relatórios do mês", () => {
    const report = monthlyReport(lines, "2026-12", { biggestLimit: 1 });
    expect(report.month).toBe("2026-12");
    expect(report.byCategory.total).toBe(320_000);
    expect(report.last12Months).toHaveLength(12);
    expect(report.comparison.monthsUsed).toBe(3);
    expect(report.biggest.map((x) => x.entryId)).toEqual(["m12"]);
  });

  it("sem opções, mostra até 5 maiores gastos e usa os 3 meses", () => {
    const report = monthlyReport(lines, "2026-12");
    expect(report.biggest).toHaveLength(3);
    expect(report.comparison.monthsUsed).toBe(3);
  });
});
