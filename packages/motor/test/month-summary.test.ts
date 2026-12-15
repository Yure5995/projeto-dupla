import { entrySchema, moneyCentsSchema } from "@rumo/tipos";
import type { Entry } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { monthRange, monthSummary } from "../src/index.js";

const cents = (value: number) => moneyCentsSchema.parse(value);
const one = (kind: string, date: string, amount: number, paid = true): Entry =>
  entrySchema.parse({ kind, date, paid, movements: [{ accountId: "corrente", amount }] });

const ledger: Entry[] = [
  one("opening", "2027-02-01", 100_000),
  one("expense", "2027-02-20", -15_000, false),
  one("income", "2027-03-05", 320_000),
  one("expense", "2027-03-06", -120_000),
  one("expense", "2027-03-10", -45_990, false),
  entrySchema.parse({
    kind: "transfer",
    date: "2027-03-07",
    paid: true,
    movements: [
      { accountId: "corrente", amount: -50_000 },
      { accountId: "poupanca", amount: 50_000 },
    ],
  }),
  one("adjustment", "2027-03-31", -350),
  one("income", "2027-04-05", 320_000, false),
  one("expense", "2027-04-10", -9_900, false),
];

describe("retrato do mês", () => {
  it("entra, sai, sobra e deve, sem contar transferência, ajuste nem saldo inicial", () => {
    expect(monthSummary(ledger, "2027-03")).toEqual({
      from: "2027-03-01",
      to: "2027-03-31",
      income: 320_000,
      expense: 165_990,
      surplus: 154_010,
      owed: 60_990,
    });
  });

  it("soma as dívidas informadas no que deve", () => {
    const summary = monthSummary(ledger, "2027-03", { debts: [cents(250_000), cents(1_234)] });
    expect(summary.owed).toBe(312_224);
  });

  it("mês que fecha no vermelho tem sobra negativa", () => {
    const summary = monthSummary(
      [one("income", "2027-02-05", 100_000), one("expense", "2027-02-28", -130_000)],
      "2027-02",
    );
    expect(summary.surplus).toBe(-30_000);
    expect(summary.to).toBe("2027-02-28");
  });

  it("recusa mês inválido e dívida negativa", () => {
    expect(() => monthRange("2027-13")).toThrow(RangeError);
    expect(() => monthRange("2027-3")).toThrow(RangeError);
    expect(monthRange("2028-02").to).toBe("2028-02-29");
    expect(() => monthSummary(ledger, "2027-03", { debts: [cents(-1)] })).toThrow(RangeError);
  });
});
