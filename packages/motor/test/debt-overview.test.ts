import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { debtOverview } from "../src/index.js";

const cents = moneyCentsSchema.parse;
const points = basisPointsSchema.parse;

describe("retrato de dívidas", () => {
  const first = {
    id: "a",
    monthlyPayment: cents(20_000),
    remainingInstallments: 6,
    remainingPrincipal: cents(100_000),
    monthlyRate: points(200),
  };
  const second = { ...first, id: "b", remainingPrincipal: cents(20_000), monthlyRate: points(500) };

  it("destaca a maior taxa e mantém os juros em reais e o peso na renda", () => {
    const summary = debtOverview([first, second], cents(400_000));
    expect(summary.totalMonthlyPayment).toBe(40_000);
    expect(summary.totalIncomeShare).toBe(1000);
    expect(summary.debts.map((debt) => debt.estimatedMonthlyInterest)).toEqual([2000, 1000]);
    expect(summary.debts[0]?.incomeShare).toBe(500);
    expect(summary.mostExpensiveKnownDebtId).toBe("b");
  });

  it("compara taxas mesmo quando falta o saldo e mantém a primeira dívida no empate", () => {
    const unknownBalance = { ...second, remainingPrincipal: null };
    const tied = { ...second, id: "c" };
    const result = debtOverview([first, unknownBalance, tied], cents(400_000));
    expect(result.mostExpensiveKnownDebtId).toBe("b");
    expect(result.debts[1]?.estimatedMonthlyInterest).toBeNull();
  });

  it("preserva juros desconhecidos e evita percentuais quando a renda é zero", () => {
    const unknown = { ...first, monthlyRate: null, remainingPrincipal: null };
    const result = debtOverview([unknown], cents(0));
    expect(result.debts[0]).toMatchObject({ estimatedMonthlyInterest: null, incomeShare: null });
    expect(result).toMatchObject({ totalIncomeShare: null, mostExpensiveKnownDebtId: null });
  });

  it("rejeita duplicidade e parcelas inválidas", () => {
    expect(() => debtOverview([first, first], cents(100))).toThrow(RangeError);
    expect(() => debtOverview([{ ...first, remainingInstallments: 0 }], cents(100))).toThrow(
      RangeError,
    );
  });

  it("rejeita taxa, saldo, pagamento e renda negativos", () => {
    expect(() => debtOverview([{ ...first, monthlyRate: points(-1) }], cents(100))).toThrow(
      RangeError,
    );
    expect(() => debtOverview([{ ...first, remainingPrincipal: cents(-1) }], cents(100))).toThrow(
      RangeError,
    );
    expect(() => debtOverview([{ ...first, monthlyPayment: cents(-1) }], cents(100))).toThrow(
      RangeError,
    );
    expect(() => debtOverview([first], cents(-1))).toThrow(RangeError);
  });
});
