import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { financingSchedule, pricePayment } from "../src/index.js";

// Casos conferidos à mão e com uma conta independente em decimal (RNF-MOT-04).
const c = (value: number) => moneyCentsSchema.parse(value);
const bp = (value: number) => basisPointsSchema.parse(value);
const input = (principal: number, rate: number, months: number) => ({
  principal: c(principal),
  monthlyRate: bp(rate),
  months,
});

describe("Tabela Price (M1-07)", () => {
  it("R$ 1.000 a 1% a.m. em 12x: parcela de R$ 88,85 e a última acerta o saldo", () => {
    expect(pricePayment(input(100_000, 100, 12))).toBe(8_885);
    const plan = financingSchedule("price", input(100_000, 100, 12));
    expect(plan.installments[0]).toEqual({
      number: 1,
      payment: 8_885,
      interest: 1_000,
      amortization: 7_885,
      balance: 92_115,
    });
    expect(plan.installments[1]).toEqual({
      number: 2,
      payment: 8_885,
      interest: 921,
      amortization: 7_964,
      balance: 84_151,
    });
    expect(plan.installments[11]).toEqual({
      number: 12,
      payment: 8_884,
      interest: 88,
      amortization: 8_796,
      balance: 0,
    });
    expect(plan).toMatchObject({ totalPaid: 106_619, totalInterest: 6_619, lastPayment: 8_884 });
  });

  it("carro: R$ 50.000 a 1,89% a.m. em 48x", () => {
    const plan = financingSchedule("price", input(5_000_000, 189, 48));
    expect(plan).toMatchObject({
      firstPayment: 159_382,
      lastPayment: 159_382,
      totalPaid: 7_650_336,
      totalInterest: 2_650_336,
    });
  });

  it("imóvel: R$ 300.000 a 0,99% a.m. em 360x", () => {
    const plan = financingSchedule("price", input(30_000_000, 99, 360));
    expect(plan.installments[0]).toMatchObject({ payment: 305_815, interest: 297_000 });
    // O arredondamento da parcela se acumula em 30 anos; a última parcela acerta o saldo.
    expect(plan.installments[359]).toEqual({
      number: 360,
      payment: 307_490,
      interest: 3_014,
      amortization: 304_476,
      balance: 0,
    });
    expect(plan).toMatchObject({ totalPaid: 110_095_075, totalInterest: 80_095_075 });
  });
});

describe("SAC (M1-07)", () => {
  it("R$ 1.200 a 1% a.m. em 12x: amortiza R$ 100 por mês e a parcela cai R$ 1 por mês", () => {
    const plan = financingSchedule("sac", input(120_000, 100, 12));
    expect(plan.installments.map((row) => row.payment)).toEqual([
      11_200, 11_100, 11_000, 10_900, 10_800, 10_700, 10_600, 10_500, 10_400, 10_300, 10_200,
      10_100,
    ]);
    // Juros = 1% × (12 + 11 + ... + 1) × R$ 100 = R$ 78.
    expect(plan).toMatchObject({ totalPaid: 127_800, totalInterest: 7_800 });
  });

  it("os centavos que sobram da amortização vão para a 1ª parcela", () => {
    expect(financingSchedule("sac", input(100_001, 100, 3)).installments).toEqual([
      { number: 1, payment: 34_335, interest: 1_000, amortization: 33_335, balance: 66_666 },
      { number: 2, payment: 34_000, interest: 667, amortization: 33_333, balance: 33_333 },
      { number: 3, payment: 33_666, interest: 333, amortization: 33_333, balance: 0 },
    ]);
  });

  it("imóvel: R$ 300.000 a 0,99% a.m. em 360x paga bem menos juros que na Price", () => {
    const plan = financingSchedule("sac", input(30_000_000, 99, 360));
    expect(plan).toMatchObject({
      firstPayment: 380_453,
      lastPayment: 84_158,
      totalPaid: 83_608_292,
      totalInterest: 53_608_292,
    });
  });
});

describe("Price e SAC juntos (M1-07)", () => {
  it("o saldo sempre zera e as amortizações somam o valor financiado", () => {
    for (const system of ["price", "sac"] as const) {
      for (const [principal, rate, months] of [
        [100_000, 100, 12],
        [123_457, 250, 7],
        [5_000_000, 189, 48],
        [30_000_000, 99, 360],
        [999, 0, 10],
      ] as const) {
        const plan = financingSchedule(system, input(principal, rate, months));
        expect(plan.installments).toHaveLength(months);
        expect(plan.installments.at(-1)?.balance).toBe(0);
        expect(plan.installments.reduce((sum, row) => sum + row.amortization, 0)).toBe(principal);
        expect(plan.totalPaid).toBe(principal + plan.totalInterest);
      }
    }
  });

  it("com poucos centavos, parcela e saldo nunca ficam negativos e o saldo termina em zero", () => {
    // Caso do Oman: 7 centavos, 5 meses, 5% a.m. A parcela de 2 centavos passava do saldo.
    const tiny = financingSchedule("price", {
      principal: moneyCentsSchema.parse(7),
      monthlyRate: basisPointsSchema.parse(500),
      months: 5,
    });
    expect(tiny.installments.map((row) => row.payment)).toEqual([2, 2, 2, 1, 0]);
    expect(tiny.installments.at(-1)!.balance).toBe(0);

    for (const system of ["price", "sac"] as const) {
      for (let principal = 1; principal <= 60; principal++) {
        for (let months = 1; months <= Math.min(principal, 12); months++) {
          for (const rate of [1, 99, 500, 2_500, 10_000]) {
            const schedule = financingSchedule(system, {
              principal: moneyCentsSchema.parse(principal),
              monthlyRate: basisPointsSchema.parse(rate),
              months,
            });
            const rows = schedule.installments;
            expect(rows).toHaveLength(months);
            expect(rows.every((row) => row.payment >= 0 && row.amortization >= 0)).toBe(true);
            expect(rows.every((row) => row.balance >= 0)).toBe(true);
            expect(rows.at(-1)!.balance).toBe(0);
            expect(rows.reduce((sum, row) => sum + row.amortization, 0)).toBe(principal);
          }
        }
      }
    }
  });

  it("sem juros as duas tabelas dão parcelas iguais, com a sobra na 1ª", () => {
    expect(pricePayment(input(1_000, 0, 3))).toBe(333);
    for (const system of ["price", "sac"] as const) {
      const plan = financingSchedule(system, input(1_000, 0, 3));
      expect(plan.installments.map((row) => row.payment)).toEqual([334, 333, 333]);
      expect(plan.totalInterest).toBe(0);
    }
  });

  it("recusa entradas inválidas", () => {
    expect(() => financingSchedule("price", input(0, 100, 12))).toThrow(RangeError);
    expect(() => financingSchedule("price", input(100_000, -1, 12))).toThrow(RangeError);
    expect(() => financingSchedule("price", input(100_000, 10_001, 12))).toThrow(RangeError);
    expect(() => financingSchedule("sac", input(100_000, 100, 0))).toThrow(RangeError);
    expect(() => financingSchedule("sac", input(100_000, 100, 601))).toThrow(RangeError);
    expect(() => financingSchedule("sac", input(5, 100, 6))).toThrow(RangeError);
    // @ts-expect-error sistema inexistente
    expect(() => financingSchedule("americano", input(100_000, 100, 12))).toThrow(RangeError);
  });
});
