import { civilDateSchema, entrySchema, moneyCentsSchema, recurrenceRuleSchema } from "@rumo/tipos";
import type { Entry } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { cashFlow } from "../src/index.js";

const date = (value: string) => civilDateSchema.parse(value);
const cents = (value: number) => moneyCentsSchema.parse(value);
const entry = (value: unknown): Entry => entrySchema.parse(value);
const one = (kind: string, day: string, accountId: string, amount: number, paid = true) =>
  entry({ kind, date: day, paid, movements: [{ accountId, amount }] });
const monthly = (startDate: string) =>
  recurrenceRuleSchema.parse({ frequency: "monthly", interval: 1, startDate });

const today = date("2027-01-20");
const cash = ["corrente", "carteira"];

// R$ 1.000 na corrente, R$ 50 na carteira e uma compra no cartão, que fica fora da previsão.
const ledger: Entry[] = [
  one("opening", "2026-12-01", "corrente", 100_000),
  one("opening", "2026-12-01", "carteira", 5_000),
  one("expense", "2027-01-10", "cartao", -30_000),
];

const day = (flow: ReturnType<typeof cashFlow>, value: string) =>
  flow.days.find((item) => item.date === value)!;

describe("cashFlow", () => {
  it("parte do saldo pago das contas de dinheiro e mostra hoje e os próximos 30 dias", () => {
    const flow = cashFlow({ today, entries: ledger, accountIds: cash });
    expect(flow.opening).toBe(105_000);
    expect(flow.days).toHaveLength(31);
    expect(flow.days[0]!.date).toBe("2027-01-20");
    expect(flow.days.at(-1)!.date).toBe("2027-02-19");
    expect(flow.days.every((item) => item.balance === 105_000)).toBe(true);
    expect(flow.firstNegative).toBeNull();
    expect(flow.lowest).toEqual({ date: today, balance: 105_000 });
  });

  it("põe cada lançamento a pagar no seu dia e ignora o que passa do horizonte", () => {
    const flow = cashFlow({
      today,
      accountIds: cash,
      entries: [
        ...ledger,
        one("income", "2027-02-05", "corrente", 320_000, false),
        one("expense", "2027-02-05", "corrente", -12_990, false),
        one("expense", "2027-02-10", "carteira", -2_000, false),
        one("expense", "2027-03-01", "corrente", -99_999, false),
      ],
    });
    expect(day(flow, "2027-02-04").balance).toBe(105_000);
    expect(day(flow, "2027-02-05")).toEqual({
      date: "2027-02-05",
      inflow: 320_000,
      outflow: 12_990,
      balance: 412_010,
    });
    expect(day(flow, "2027-02-10").balance).toBe(410_010);
    expect(flow.days.at(-1)!.balance).toBe(410_010);
  });

  it("o que venceu e não foi pago cai hoje", () => {
    const flow = cashFlow({
      today,
      accountIds: cash,
      entries: [...ledger, one("expense", "2027-01-05", "corrente", -25_000, false)],
    });
    expect(flow.opening).toBe(105_000);
    expect(flow.days[0]).toMatchObject({ outflow: 25_000, balance: 80_000 });
  });

  it("conta as recorrências, com dia 31 em mês curto, sem repetir o que já virou lançamento", () => {
    const flow = cashFlow({
      today,
      days: 45,
      accountIds: cash,
      entries: [...ledger, one("expense", "2027-01-31", "corrente", -150_000, false)],
      recurrences: [
        // Aluguel todo dia 31. O de janeiro já foi gerado e está nos lançamentos.
        {
          rule: monthly("2026-10-31"),
          amount: cents(-150_000),
          accountId: "corrente",
          skip: [date("2027-01-31")],
        },
        // Salário todo dia 5.
        { rule: monthly("2026-06-05"), amount: cents(320_000), accountId: "corrente" },
        // Recorrência numa conta fora da previsão não conta.
        { rule: monthly("2026-06-25"), amount: cents(-1_000), accountId: "poupanca" },
      ],
    });
    expect(day(flow, "2027-01-31").outflow).toBe(150_000);
    expect(day(flow, "2027-02-05").inflow).toBe(320_000);
    expect(day(flow, "2027-02-28").outflow).toBe(150_000);
    expect(day(flow, "2027-01-25").outflow).toBe(0);
    expect(flow.days.at(-1)).toMatchObject({
      date: "2027-03-06",
      balance: 105_000 + 320_000 * 2 - 150_000 * 2,
    });
  });

  it("a fatura do cartão sai no vencimento; a atrasada sai hoje", () => {
    const flow = cashFlow({
      today,
      accountIds: cash,
      entries: ledger,
      invoices: [
        { dueDate: date("2027-01-15"), amount: cents(10_000) },
        { dueDate: date("2027-02-10"), amount: cents(30_000) },
        { dueDate: date("2027-03-10"), amount: cents(50_000) },
      ],
    });
    expect(flow.days[0]).toMatchObject({ outflow: 10_000, balance: 95_000 });
    expect(day(flow, "2027-02-10")).toMatchObject({ outflow: 30_000, balance: 65_000 });
    expect(flow.days.at(-1)!.balance).toBe(65_000);
    expect(() =>
      cashFlow({
        today,
        accountIds: cash,
        entries: ledger,
        invoices: [{ dueDate: today, amount: cents(-1) }],
      }),
    ).toThrow(RangeError);
  });

  it("transferência para conta fora da previsão sai; entre contas da previsão não aparece", () => {
    const transfer = (to: string) =>
      entry({
        kind: "transfer",
        date: "2027-01-25",
        paid: false,
        movements: [
          { accountId: "corrente", amount: -20_000 },
          { accountId: to, amount: 20_000 },
        ],
      });
    const inside = cashFlow({
      today,
      accountIds: cash,
      entries: [...ledger, transfer("carteira")],
    });
    expect(day(inside, "2027-01-25")).toMatchObject({ inflow: 0, outflow: 0, balance: 105_000 });
    const outside = cashFlow({
      today,
      accountIds: cash,
      entries: [...ledger, transfer("poupanca")],
    });
    expect(day(outside, "2027-01-25")).toMatchObject({ outflow: 20_000, balance: 85_000 });
  });

  it("avisa o primeiro dia negativo e o menor saldo", () => {
    const flow = cashFlow({
      today,
      accountIds: cash,
      entries: [
        ...ledger,
        one("expense", "2027-02-01", "corrente", -100_000, false),
        one("expense", "2027-02-03", "corrente", -10_000, false),
        one("expense", "2027-02-07", "corrente", -10_000, false),
        one("income", "2027-02-10", "corrente", 50_000, false),
      ],
    });
    expect(day(flow, "2027-02-01").balance).toBe(5_000);
    expect(flow.firstNegative).toBe("2027-02-03");
    expect(flow.lowest).toEqual({ date: "2027-02-07", balance: -15_000 });

    const already = cashFlow({
      today,
      accountIds: cash,
      entries: [one("opening", "2026-12-01", "corrente", -500)],
    });
    expect(already.firstNegative).toBe(today);

    // Zerar não é ficar negativo.
    const zero = cashFlow({
      today,
      accountIds: cash,
      entries: [...ledger, one("expense", "2027-01-22", "corrente", -105_000, false)],
    });
    expect(day(zero, "2027-01-22").balance).toBe(0);
    expect(zero.firstNegative).toBeNull();
  });

  it("exige as contas de dinheiro, para o cartão não contar duas vezes", () => {
    // Caso do Oman: R$ 1.000 na conta, compra de R$ 300 no cartão e a fatura de R$ 300.
    const flow = cashFlow({
      today,
      accountIds: ["corrente"],
      entries: [
        one("opening", "2026-12-01", "corrente", 100_000),
        one("expense", "2027-01-10", "cartao", -30_000, false),
      ],
      invoices: [{ dueDate: date("2027-02-10"), amount: cents(30_000) }],
    });
    expect(flow.days.at(-1)!.balance).toBe(70_000);
    expect(() => cashFlow({ today, accountIds: [], entries: ledger })).toThrow(RangeError);
  });

  it("o horizonte vai de 1 a 366 dias", () => {
    expect(cashFlow({ today, days: 1, accountIds: cash, entries: ledger }).days).toHaveLength(2);
    expect(cashFlow({ today, days: 366, accountIds: cash, entries: ledger }).days).toHaveLength(
      367,
    );
    for (const days of [0, 367, 1.5]) {
      expect(() => cashFlow({ today, days, accountIds: cash, entries: ledger })).toThrow(
        RangeError,
      );
    }
  });

  it("atravessa a virada do ano e fevereiro de ano bissexto", () => {
    const flow = cashFlow({
      today: date("2027-12-20"),
      days: 80,
      accountIds: cash,
      entries: ledger,
    });
    const dates = flow.days.map((item) => item.date);
    expect(dates).toContain("2028-01-01");
    expect(dates).toContain("2028-02-29");
    expect(new Set(dates).size).toBe(81);
  });
});
