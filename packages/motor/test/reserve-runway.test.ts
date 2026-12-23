import type { MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { reserveRunway } from "../src/index.js";

const c = (value: number) => value as MoneyCents;
const run = (balances: number[], monthlyExpense: number) =>
  reserveRunway({ balances: balances.map(c), monthlyExpense: c(monthlyExpense) });

describe("quanto tempo a reserva aguenta (RF-IDE-78)", () => {
  it("divide a reserva pelo gasto do mês", () => {
    // R$ 10.000 + R$ 3.500 com gasto de R$ 3.000: 4 meses e meio.
    expect(run([1_000_000, 350_000], 300_000)).toEqual({
      reserve: 1_350_000,
      covers: { months: 4, days: 15 },
    });
  });

  it("mês exato não sobra dia, e menos de um mês vira só dias", () => {
    expect(run([900_000], 300_000).covers).toEqual({ months: 3, days: 0 });
    expect(run([100_000], 300_000).covers).toEqual({ months: 0, days: 10 });
  });

  it("arredonda para baixo: por um centavo a menos, não completa o mês", () => {
    expect(run([899_999], 300_000).covers).toEqual({ months: 2, days: 29 });
    expect(run([1], 300_000).covers).toEqual({ months: 0, days: 0 });
  });

  it("conta no negativo desconta, e a reserva nunca fica abaixo de zero", () => {
    expect(run([600_000, -300_000], 300_000)).toEqual({
      reserve: 300_000,
      covers: { months: 1, days: 0 },
    });
    expect(run([100_000, -300_000], 300_000)).toEqual({
      reserve: 0,
      covers: { months: 0, days: 0 },
    });
    expect(run([], 300_000)).toEqual({ reserve: 0, covers: { months: 0, days: 0 } });
  });

  it("sem gasto para medir, não inventa um tempo", () => {
    expect(run([500_000], 0)).toEqual({ reserve: 500_000, covers: null });
    // Mês só com estorno: o gasto fica negativo.
    expect(run([500_000], -1_000).covers).toBeNull();
  });

  it("recusa valor que não é inteiro e soma grande demais", () => {
    expect(() => run([1.5], 100)).toThrow(RangeError);
    expect(() => run([100], 1.5)).toThrow(RangeError);
    expect(() => run([Number.MAX_SAFE_INTEGER, 1], 100)).toThrow(RangeError);
  });
});
