import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { monthlyDepositFor, saveUntil } from "../src/index.js";

// Casos conferidos à mão e com uma conta independente em decimal (RNF-MOT-04).
const c = (value: number) => moneyCentsSchema.parse(value);
const bp = (value: number) => basisPointsSchema.parse(value);
const plan = (target: number, initial: number, deposit: number, rate: number) =>
  saveUntil({
    target: c(target),
    initial: c(initial),
    monthlyDeposit: c(deposit),
    monthlyRate: bp(rate),
  });
const deposit = (target: number, initial: number, months: number, rate: number) =>
  monthlyDepositFor({ target: c(target), initial: c(initial), months, monthlyRate: bp(rate) });

describe("juntar com rendimento: em quantos meses (M1-08)", () => {
  it("sem rendimento: R$ 12.000 guardando R$ 1.000 por mês leva 12 meses", () => {
    expect(plan(1_200_000, 0, 100_000, 0)).toMatchObject({
      months: 12,
      totalDeposited: 1_200_000,
      totalYield: 0,
      finalBalance: 1_200_000,
    });
  });

  it("o depósito entra no fim do mês e rende a partir do mês seguinte", () => {
    // 0,5% a.m.: mês 1 não rende; mês 2 rende 0,5% de R$ 1.000; mês 3 rende 0,5% de R$ 2.005.
    const result = plan(1_200_000, 0, 100_000, 50);
    expect(result.rows.slice(0, 3)).toEqual([
      { month: 1, yield: 0, deposit: 100_000, balance: 100_000 },
      { month: 2, yield: 500, deposit: 100_000, balance: 200_500 },
      { month: 3, yield: 1_003, deposit: 100_000, balance: 301_503 },
    ]);
    expect(result).toMatchObject({
      months: 12,
      totalDeposited: 1_200_000,
      totalYield: 33_558,
      finalBalance: 1_233_558,
    });
  });

  it("carro de R$ 60.000 com R$ 10.000 guardados, R$ 1.500 por mês a 0,80% a.m.", () => {
    expect(plan(6_000_000, 1_000_000, 150_000, 80)).toMatchObject({
      months: 29,
      totalDeposited: 1_000_000 + 29 * 150_000,
      totalYield: 784_134,
      finalBalance: 6_134_134,
    });
  });

  it("quem já tem o valor chega em 0 meses", () => {
    expect(plan(500_000, 500_000, 0, 80)).toMatchObject({ months: 0, rows: [], totalYield: 0 });
  });

  it("se não chega em 50 anos, months é null", () => {
    const result = plan(100_000_000, 0, 1_000, 0);
    expect(result.months).toBeNull();
    expect(result.rows).toHaveLength(600);
    expect(result.finalBalance).toBe(600_000);
  });
});

describe("juntar com rendimento: quanto guardar por mês (M1-08)", () => {
  it("R$ 10.000 em 12 meses a 0,5% a.m.: R$ 810,67 por mês", () => {
    // A fórmula fechada dá R$ 810,66; com o arredondamento mês a mês, falta 1 centavo.
    expect(deposit(1_000_000, 0, 12, 50)).toBe(81_067);
    expect(plan(1_000_000, 0, 81_067, 50).months).toBe(12);
    expect(plan(1_000_000, 0, 81_066, 50).months).toBe(13);
  });

  it("carro de R$ 60.000 em 24 meses com R$ 10.000 guardados a 0,80% a.m.", () => {
    const amount = deposit(6_000_000, 1_000_000, 24, 80);
    expect(amount).toBe(181_803);
    expect(plan(6_000_000, 1_000_000, amount, 80).months).toBe(24);
  });

  it("sem rendimento arredonda para cima, ao centavo", () => {
    // (R$ 10.000,00 − R$ 0,01) / 7 = 142857 centavos exatos.
    expect(deposit(1_000_000, 1, 7, 0)).toBe(142_857);
    expect(deposit(1_000_000, 0, 7, 0)).toBe(142_858);
  });

  it("quem já chega só com o rendimento não precisa guardar nada", () => {
    expect(deposit(1_000_000, 990_000, 3, 50)).toBe(0);
  });

  it("recusa entradas inválidas", () => {
    expect(() => plan(0, 0, 100, 50)).toThrow(RangeError);
    expect(() => plan(1_000, -1, 100, 50)).toThrow(RangeError);
    expect(() => plan(1_000, 0, -100, 50)).toThrow(RangeError);
    expect(() => plan(1_000, 0, 100, -1)).toThrow(RangeError);
    expect(() => plan(1_000, 0, 100, 10_001)).toThrow(RangeError);
    expect(() => deposit(1_000, 0, 0, 50)).toThrow(RangeError);
    expect(() => deposit(1_000, 0, 601, 50)).toThrow(RangeError);
    expect(() => deposit(1_000, 0, 1.5, 50)).toThrow(RangeError);
  });
});
