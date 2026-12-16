import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { installmentPlan, splitInstallments } from "../src/index.js";

// Casos conferidos à mão (RNF-MOT-04).
const d = (value: string) => civilDateSchema.parse(value);
const c = (value: number) => moneyCentsSchema.parse(value);

describe("parcelamento em centavos (M1-02)", () => {
  it("R$ 100,00 em 3x: o centavo que sobra vai para a 1ª parcela", () => {
    expect(splitInstallments(c(10_000), 3)).toEqual([3334, 3333, 3333]);
  });

  it("todos os centavos que sobram vão juntos para a 1ª parcela", () => {
    // R$ 1,00 em 7x: 7 × 14 = 98, sobram 2 centavos.
    expect(splitInstallments(c(100), 7)).toEqual([16, 14, 14, 14, 14, 14, 14]);
  });

  it("divisão exata e à vista", () => {
    expect(splitInstallments(c(120_000), 3)).toEqual([40_000, 40_000, 40_000]);
    expect(splitInstallments(c(4_990), 1)).toEqual([4_990]);
    expect(splitInstallments(c(5), 5)).toEqual([1, 1, 1, 1, 1]);
  });

  it("a soma das parcelas é sempre o total", () => {
    for (const total of [1, 99, 100, 101, 9_999, 123_457, 99_999_999]) {
      for (const count of [1, 2, 3, 7, 10, 12, 24, 99]) {
        if (total < count) continue;
        const parts = splitInstallments(c(total), count);
        expect(parts).toHaveLength(count);
        expect(parts.reduce((sum, part) => sum + part, 0)).toBe(total);
        expect(parts.slice(1).every((part) => part === parts[1])).toBe(true);
      }
    }
  });

  it("recusa número de parcelas ou total inválidos", () => {
    expect(() => splitInstallments(c(1_000), 0)).toThrow(RangeError);
    expect(() => splitInstallments(c(1_000), 100)).toThrow(RangeError);
    expect(() => splitInstallments(c(1_000), 2.5)).toThrow(RangeError);
    expect(() => splitInstallments(c(4), 5)).toThrow(RangeError);
    expect(() => splitInstallments(c(0), 1)).toThrow(RangeError);
    expect(() => splitInstallments(c(-300), 3)).toThrow(RangeError);
  });

  it("cada parcela vai para a fatura do mês seguinte, virando o ano", () => {
    // Fecha dia 5, vence dia 15. Compra em 10/11 já passou do fechamento: 1ª parcela na fatura de dezembro.
    const plan = installmentPlan({ closingDay: 5, dueDay: 15 }, d("2027-11-10"), c(120_000), 3);
    expect(
      plan.map(({ number, amount, invoice }) => [number, amount, invoice.month, invoice.dueOn]),
    ).toEqual([
      [1, 40_000, "2027-12", "2027-12-15"],
      [2, 40_000, "2028-01", "2028-01-15"],
      [3, 40_000, "2028-02", "2028-02-15"],
    ]);
  });

  it("compra no dia do fechamento: a 1ª parcela já vai para a fatura seguinte", () => {
    const plan = installmentPlan({ closingDay: 5, dueDay: 15 }, d("2027-03-05"), c(10_000), 2);
    expect(plan.map((p) => p.invoice.month)).toEqual(["2027-04", "2027-05"]);
    expect(plan.map((p) => p.amount)).toEqual([5_000, 5_000]);
  });

  it("fechamento dia 31 passa por fevereiro curto sem pular fatura", () => {
    const plan = installmentPlan({ closingDay: 31, dueDay: 10 }, d("2027-01-15"), c(10_001), 3);
    expect(plan).toEqual([
      {
        number: 1,
        amount: 3_335,
        invoice: {
          month: "2027-01",
          opensOn: "2026-12-31",
          closesOn: "2027-01-31",
          dueOn: "2027-02-10",
        },
      },
      {
        number: 2,
        amount: 3_333,
        invoice: {
          month: "2027-02",
          opensOn: "2027-01-31",
          closesOn: "2027-02-28",
          dueOn: "2027-03-10",
        },
      },
      {
        number: 3,
        amount: 3_333,
        invoice: {
          month: "2027-03",
          opensOn: "2027-02-28",
          closesOn: "2027-03-31",
          dueOn: "2027-04-10",
        },
      },
    ]);
  });
});
