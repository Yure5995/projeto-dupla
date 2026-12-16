import { civilDateSchema, entrySchema, moneyCentsSchema } from "@rumo/tipos";
import type { Entry } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { balanceAdjustment, balances, incomeAndExpense } from "../src/index.js";

const date = (value: string) => civilDateSchema.parse(value);
const cents = (value: number) => moneyCentsSchema.parse(value);
const entry = (value: unknown): Entry => entrySchema.parse(value);
const one = (kind: string, day: string, accountId: string, amount: number, paid = true) =>
  entry({ kind, date: day, paid, movements: [{ accountId, amount }] });

const ledger: Entry[] = [
  one("opening", "2027-03-01", "corrente", 150_000),
  one("opening", "2027-03-01", "carteira", 5_000),
  one("income", "2027-03-05", "corrente", 320_000),
  one("expense", "2027-03-06", "corrente", -12_990),
  entry({
    kind: "transfer",
    date: "2027-03-07",
    paid: true,
    movements: [
      { accountId: "corrente", amount: -50_000 },
      { accountId: "poupanca", amount: 50_000 },
    ],
  }),
  one("expense", "2027-03-10", "carteira", -1_550),
  one("expense", "2027-03-20", "corrente", -89_900, false),
  one("adjustment", "2027-03-31", "carteira", -350),
];

describe("saldos", () => {
  it("soma os movimentos pagos por conta e no total", () => {
    expect(balances(ledger)).toEqual({
      byAccount: { corrente: 407_010, carteira: 3_100, poupanca: 50_000 },
      total: 460_110,
    });
  });

  it("transferência muda as contas mas não muda o total", () => {
    const before = balances(ledger, { asOf: date("2027-03-06") });
    const after = balances(ledger, { asOf: date("2027-03-07") });
    expect(after.byAccount.corrente).toBe(before.byAccount.corrente! - 50_000);
    expect(after.byAccount.poupanca).toBe(50_000);
    expect(after.total).toBe(before.total);
  });

  it("conta só até a data pedida e mostra contas sem movimento com zero", () => {
    expect(
      balances(ledger, { asOf: date("2027-03-05"), accountIds: ["corrente", "dinheiro"] }),
    ).toEqual({ byAccount: { corrente: 470_000, dinheiro: 0 }, total: 470_000 });
  });

  it("não perde centavos em valores grandes", () => {
    const big = [one("opening", "2027-01-01", "a", 9_007_199_254_740_000)];
    expect(balances([...big, one("income", "2027-01-02", "a", 991)]).total).toBe(
      9_007_199_254_740_991,
    );
    expect(() => balances([...big, one("income", "2027-01-02", "a", 992)])).toThrow(RangeError);
  });
});

describe("entradas e gastos", () => {
  it("transferência, ajuste e saldo inicial não são gasto nem entrada", () => {
    expect(incomeAndExpense(ledger, date("2027-03-01"), date("2027-03-31"))).toEqual({
      income: 320_000,
      expense: 14_540,
    });
  });

  it("respeita o período", () => {
    expect(incomeAndExpense(ledger, date("2027-03-06"), date("2027-03-09"))).toEqual({
      income: 0,
      expense: 12_990,
    });
  });
});

describe("ajuste de saldo", () => {
  it("registra a diferença para bater com o banco", () => {
    const adjustment = balanceAdjustment(
      "carteira",
      date("2027-04-01"),
      cents(3_100),
      cents(2_000),
    );
    expect(adjustment).toEqual(one("adjustment", "2027-04-01", "carteira", -1_100));
    expect(balances([...ledger, adjustment!]).byAccount.carteira).toBe(2_000);
  });

  it("não cria ajuste quando já está igual", () => {
    expect(balanceAdjustment("carteira", date("2027-04-01"), cents(10), cents(10))).toBeNull();
  });
});
