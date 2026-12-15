import { civilDateSchema, entrySchema, moneyCentsSchema } from "@rumo/tipos";
import type { Entry } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { categoryBudgetStatus, freeToSpend, suggestBudget } from "../src/index.js";

const date = (value: string) => civilDateSchema.parse(value);
const cents = (value: number) => moneyCentsSchema.parse(value);
const entry = (value: unknown): Entry => entrySchema.parse(value);
const one = (kind: string, day: string, amount: number, paid = true) =>
  entry({ kind, date: day, paid, movements: [{ accountId: "corrente", amount }] });

// Março de 2027: salário de R$ 4.000, aluguel de R$ 1.500 a pagar e R$ 500 de compras.
const march: Entry[] = [
  one("opening", "2027-02-01", 900_000),
  one("income", "2027-03-05", 400_000),
  one("expense", "2027-03-10", -150_000, false),
  one("expense", "2027-03-12", -50_000),
  one("expense", "2027-02-20", -99_000),
  entry({
    kind: "transfer",
    date: "2027-03-15",
    paid: true,
    movements: [
      { accountId: "corrente", amount: -100_000 },
      { accountId: "poupanca", amount: 100_000 },
    ],
  }),
];

describe("freeToSpend", () => {
  it("entra menos sai no mês de hoje, dividido pelos dias que faltam contando hoje", () => {
    const result = freeToSpend(march, date("2027-03-17"));
    expect(result).toEqual({
      month: "2027-03",
      income: 400_000,
      committed: 200_000,
      reserve: 0,
      free: 200_000,
      daysLeft: 15,
      // 200.000 / 15 = 13.333,33: arredonda para baixo.
      perDay: 13_333,
    });
  });

  it("tira o que a pessoa vai guardar e no último dia sobra um dia", () => {
    const result = freeToSpend(march, date("2027-03-31"), { reserve: cents(50_000) });
    expect(result).toMatchObject({ free: 150_000, daysLeft: 1, perDay: 150_000 });
    expect(() => freeToSpend(march, date("2027-03-31"), { reserve: cents(-1) })).toThrow(
      RangeError,
    );
  });

  it("no vermelho, o livre é negativo e o por dia é zero", () => {
    const result = freeToSpend(
      [...march, one("expense", "2027-03-20", -300_000, false)],
      date("2027-03-01"),
    );
    expect(result).toMatchObject({ free: -100_000, daysLeft: 31, perDay: 0 });
  });

  it("fevereiro de ano bissexto conta 29 dias", () => {
    expect(freeToSpend([], date("2028-02-01")).daysLeft).toBe(29);
  });
});

describe("categoryBudgetStatus", () => {
  it("avisa aos 80% e aos 100%", () => {
    expect(categoryBudgetStatus(cents(100_000), cents(79_999))).toEqual({
      limit: 100_000,
      spent: 79_999,
      remaining: 20_001,
      used: 7_999,
      level: "ok",
    });
    expect(categoryBudgetStatus(cents(100_000), cents(80_000)).level).toBe("warning");
    expect(categoryBudgetStatus(cents(100_000), cents(99_999)).level).toBe("warning");
    expect(categoryBudgetStatus(cents(100_000), cents(100_000))).toMatchObject({
      level: "exceeded",
      remaining: 0,
      used: 10_000,
    });
    expect(categoryBudgetStatus(cents(100_000), cents(130_000))).toMatchObject({
      remaining: -30_000,
      used: 13_000,
    });
  });

  it("estorno maior que o gasto não dá uso negativo; limite tem que ser positivo", () => {
    expect(categoryBudgetStatus(cents(100_000), cents(-5_000))).toMatchObject({
      used: 0,
      remaining: 105_000,
      level: "ok",
    });
    expect(() => categoryBudgetStatus(cents(0), cents(0))).toThrow(RangeError);
  });
});

describe("suggestBudget", () => {
  const line = (day: string, amount: number, categoryId: string | null) => ({
    date: date(day),
    amount: cents(amount),
    categoryId,
  });

  it("média dos 3 meses anteriores por categoria, do maior para o menor", () => {
    const result = suggestBudget(
      [
        line("2026-12-15", 60_000, "mercado"),
        line("2027-01-10", 50_000, "mercado"),
        line("2027-02-05", 40_001, "mercado"),
        line("2027-01-20", 9_000, "lazer"),
        line("2027-02-28", 1_000, null),
        // Fora da janela: novembro e o próprio mês.
        line("2026-11-30", 999_999, "mercado"),
        line("2027-03-01", 999_999, "lazer"),
      ],
      "2027-03",
    );
    expect(result).toEqual({
      monthsUsed: 3,
      categories: [
        // 150.001 / 3 = 50.000,33.
        { categoryId: "mercado", amount: 50_000 },
        { categoryId: "lazer", amount: 3_000 },
        { categoryId: null, amount: 333 },
      ],
    });
  });

  it("mês acompanhado sem gasto entra como zero na média", () => {
    // Caso do Oman: R$ 100 em outubro, nada em novembro e R$ 100 em dezembro dá R$ 66,67.
    const result = suggestBudget(
      [line("2026-10-08", 10_000, "mercado"), line("2026-12-08", 10_000, "mercado")],
      "2027-01",
    );
    expect(result).toEqual({
      monthsUsed: 3,
      categories: [{ categoryId: "mercado", amount: 6_667 }],
    });
  });

  it("quem começou há pouco tem a média só dos meses que já acompanha", () => {
    const expenses = [line("2027-02-10", 45_000, "mercado"), line("2026-12-10", 99_000, "mercado")];
    expect(suggestBudget(expenses, "2027-03", { trackingSince: date("2027-02-25") })).toEqual({
      monthsUsed: 1,
      categories: [{ categoryId: "mercado", amount: 45_000 }],
    });
    // Começou em janeiro e não gastou em janeiro: janeiro entra como zero.
    expect(
      suggestBudget([line("2027-02-10", 45_000, "mercado")], "2027-03", {
        trackingSince: date("2027-01-15"),
      }),
    ).toEqual({ monthsUsed: 2, categories: [{ categoryId: "mercado", amount: 22_500 }] });
    expect(suggestBudget(expenses, "2027-03", { trackingSince: date("2027-03-01") })).toEqual({
      monthsUsed: 0,
      categories: [],
    });
  });

  it("atravessa a virada do ano, tira categoria só com estorno e aceita histórico vazio", () => {
    const result = suggestBudget(
      [
        line("2026-11-03", 30_000, "farmacia"),
        line("2026-12-03", 10_000, "roupa"),
        line("2026-12-04", -10_000, "roupa"),
      ],
      "2027-01",
    );
    expect(result).toEqual({
      monthsUsed: 3,
      categories: [{ categoryId: "farmacia", amount: 10_000 }],
    });
    expect(suggestBudget([], "2027-01")).toEqual({ monthsUsed: 3, categories: [] });
    expect(() => suggestBudget([], "2027-13")).toThrow(RangeError);
  });
});
