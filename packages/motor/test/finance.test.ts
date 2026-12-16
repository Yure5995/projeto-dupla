import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { amountAtRate, formatBRL, roundRatio, todayInSaoPaulo } from "../src/index.js";

describe("motor financeiro", () => {
  it("arredonda empates para longe de zero", () => {
    expect(roundRatio(-5n, 2n)).toBe(-3n);
    expect(roundRatio(5n, 2n)).toBe(3n);
    expect(roundRatio(4n, 3n)).toBe(1n);
    expect(() => roundRatio(1n, 0n)).toThrow(RangeError);
    expect(amountAtRate(moneyCentsSchema.parse(125), basisPointsSchema.parse(1200))).toBe(15);
  });

  it("preserva o sinal e todos os centavos na formatação em reais", () => {
    expect(formatBRL(moneyCentsSchema.parse(123456)).replace(/\s+/g, " ")).toBe("R$ 1.234,56");
    expect(formatBRL(moneyCentsSchema.parse(-1)).replace(/\s+/g, " ")).toBe("-R$ 0,01");
    expect(formatBRL(moneyCentsSchema.parse(Number.MAX_SAFE_INTEGER))).toContain(",91");
  });

  it("usa a virada do dia de São Paulo", () => {
    expect(todayInSaoPaulo(new Date("2026-01-01T02:59:59Z"))).toBe("2025-12-31");
    expect(todayInSaoPaulo(new Date("2026-01-01T03:00:00Z"))).toBe("2026-01-01");
  });
});
