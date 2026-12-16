import { civilDateSchema, entrySchema, moneyCentsSchema } from "@rumo/tipos";
import type { Entry } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { cashFlow, simulateCashFlow } from "../src/index.js";

const date = (value: string) => civilDateSchema.parse(value);
const cents = (value: number) => moneyCentsSchema.parse(value);
const entry = (value: unknown): Entry => entrySchema.parse(value);
const one = (kind: string, day: string, amount: number, paid = true) =>
  entry({ kind, date: day, paid, movements: [{ accountId: "corrente", amount }] });

const today = date("2027-01-20");

// R$ 1.000 hoje, aluguel de R$ 800 no dia 25 e salário de R$ 3.000 no dia 5.
const flow = cashFlow({
  today,
  entries: [
    one("opening", "2026-12-01", 100_000),
    one("expense", "2027-01-25", -80_000, false),
    one("income", "2027-02-05", 300_000, false),
  ],
  accountIds: ["corrente"],
});

const day = (result: ReturnType<typeof cashFlow>, value: string) =>
  result.days.find((item) => item.date === value)!;

describe("simulateCashFlow", () => {
  it("um gasto extra baixa o saldo daquele dia em diante e pode deixar o saldo negativo", () => {
    const result = simulateCashFlow(flow, { date: date("2027-01-22"), amount: cents(-50_000) });
    expect(result.opening).toBe(100_000);
    expect(day(result, "2027-01-21").balance).toBe(100_000);
    expect(day(result, "2027-01-22")).toEqual({
      date: "2027-01-22",
      inflow: 0,
      outflow: 50_000,
      balance: 50_000,
    });
    expect(day(result, "2027-01-25").balance).toBe(-30_000);
    expect(result.firstNegative).toBe("2027-01-25");
    expect(result.lowest).toEqual({ date: "2027-01-25", balance: -30_000 });
    expect(day(result, "2027-02-05").balance).toBe(270_000);
    // A previsão original não muda.
    expect(flow.firstNegative).toBeNull();
    expect(day(flow, "2027-01-22").balance).toBe(100_000);
  });

  it("uma entrada a mais soma no que já entra no dia e pode tirar o saldo do negativo", () => {
    const short = simulateCashFlow(flow, { date: date("2027-01-20"), amount: cents(-90_000) });
    expect(short.firstNegative).toBe("2027-01-25");
    const fixed = simulateCashFlow(short, { date: date("2027-02-05"), amount: cents(10_000) });
    expect(day(fixed, "2027-02-05").inflow).toBe(310_000);
    expect(fixed.firstNegative).toBe("2027-01-25");
    const early = simulateCashFlow(short, { date: date("2027-01-24"), amount: cents(70_000) });
    expect(early.firstNegative).toBeNull();
    // R$ 100 hoje, R$ 700 a mais no dia 24 e R$ 800 de aluguel no dia 25: o dia 25 fecha em zero.
    expect(early.lowest).toEqual({ date: "2027-01-25", balance: 0 });
  });

  it("um gasto no mesmo dia de outro gasto soma na saída do dia", () => {
    const result = simulateCashFlow(flow, { date: date("2027-01-25"), amount: cents(-1_000) });
    expect(day(result, "2027-01-25").outflow).toBe(81_000);
    expect(day(result, "2027-01-25").balance).toBe(19_000);
  });

  it("no empate do menor saldo fica o primeiro dia", () => {
    const flat = cashFlow({
      today,
      days: 3,
      entries: [one("opening", "2026-12-01", 5_000)],
      accountIds: ["corrente"],
    });
    const result = simulateCashFlow(flat, { date: date("2027-01-23"), amount: cents(1_000) });
    expect(result.lowest).toEqual({ date: "2027-01-20", balance: 5_000 });
  });

  it("recusa valor zero, dia fora da previsão e previsão vazia", () => {
    expect(() => simulateCashFlow(flow, { date: today, amount: cents(0) })).toThrow(RangeError);
    expect(() => simulateCashFlow(flow, { date: date("2027-01-19"), amount: cents(-100) })).toThrow(
      "Escolha um dia dentro da previsão.",
    );
    expect(() => simulateCashFlow(flow, { date: date("2027-02-20"), amount: cents(-100) })).toThrow(
      "Escolha um dia dentro da previsão.",
    );
    const empty = { ...flow, days: [] };
    expect(() => simulateCashFlow(empty, { date: today, amount: cents(-100) })).toThrow(
      "A previsão está vazia",
    );
  });

  it("recusa valor grande demais para centavos", () => {
    const huge = cents(Number.MAX_SAFE_INTEGER);
    expect(() => simulateCashFlow(flow, { date: date("2027-02-05"), amount: huge })).toThrow(
      "Valor grande demais",
    );
  });
});
