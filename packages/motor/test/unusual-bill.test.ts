import type { MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { unusualBill } from "../src/index.js";

// Conta fora do normal (RF-IDE-19): 30% ou mais acima da média, com pelo menos 3 contas anteriores.

const cents = (...values: number[]) => values as MoneyCents[];
const check = (amount: number, ...previous: number[]) =>
  unusualBill(amount as MoneyCents, cents(...previous));

describe("conta fora do normal", () => {
  it("avisa quando vem muito acima da média, com a média e quanto passou", () => {
    expect(check(29_000, 18_000, 20_000, 22_000)).toEqual({ average: 20_000, above: 4_500 });
  });

  it("30% certos já avisam; um centavo a menos, não", () => {
    expect(check(13_000, 10_000, 10_000, 10_000)).toEqual({ average: 10_000, above: 3_000 });
    expect(check(12_999, 10_000, 10_000, 10_000)).toBeNull();
  });

  it("compara com a média exata, não com a arredondada", () => {
    // Média 100,333...: 30% acima dá 130,43.
    expect(check(130, 100, 100, 101)).toBeNull();
    expect(check(131, 100, 100, 101)).toEqual({ average: 100, above: 3_056 });
  });

  it("não avisa com menos de 3 contas anteriores", () => {
    expect(check(90_000)).toBeNull();
    expect(check(90_000, 10_000, 10_000)).toBeNull();
  });

  it("conta igual ou abaixo da média está dentro do normal", () => {
    expect(check(10_000, 10_000, 10_000, 10_000)).toBeNull();
    expect(check(5_000, 10_000, 10_000, 10_000)).toBeNull();
  });

  it("recusa valor zerado, negativo ou quebrado", () => {
    expect(() => check(0, 100, 100, 100)).toThrow(RangeError);
    expect(() => check(100, 100, -100, 100)).toThrow(RangeError);
    expect(() => check(100.5, 100, 100, 100)).toThrow(RangeError);
  });
});
