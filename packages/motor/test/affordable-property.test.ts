import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { affordableProperty, financingSchedule } from "../src/index.js";
import type { AffordablePropertyInput } from "../src/index.js";

const c = (value: number) => value as MoneyCents;
const bp = (value: number) => value as BasisPoints;

// Renda de R$ 10.000: 30% dá uma parcela de até R$ 3.000. Entrada de R$ 100.000.
const run = (extra: Partial<AffordablePropertyInput> = {}) =>
  affordableProperty({
    monthlyIncome: c(1_000_000),
    downPayment: c(10_000_000),
    monthlyRate: bp(100),
    months: 100,
    system: "sac",
    ...extra,
  });

describe("até quanto posso pagar num imóvel (RF-IDE-51)", () => {
  it("SAC: a 1ª parcela ocupa o que cabe na renda", () => {
    // 1% ao mês em 100 meses: a 1ª parcela é 2% do financiado. R$ 3.000 ÷ 2% = R$ 150.000.
    expect(run()).toEqual({
      price: 25_000_000,
      downPayment: 10_000_000,
      financed: 15_000_000,
      maxPayment: 300_000,
      limitedBy: "income",
    });
  });

  it("a parcela do resultado cabe, e R$ 10 a mais no financiado já não caberia", () => {
    for (const system of ["price", "sac"] as const) {
      for (const [monthlyRate, months] of [
        [80, 420],
        [95, 360],
        [100, 1],
        [0, 240],
      ] as const) {
        const result = run({
          system,
          monthlyRate: bp(monthlyRate),
          months,
          downPaymentShare: bp(0),
        });
        const first = (principal: number) =>
          financingSchedule(system, {
            principal: c(principal),
            monthlyRate: bp(monthlyRate),
            months,
          }).firstPayment;
        expect(first(result.financed), `${system} ${monthlyRate} ${months}`).toBeLessThanOrEqual(
          result.maxPayment,
        );
        expect(first(result.financed + 1_000)).toBeGreaterThan(result.maxPayment);
      }
    }
  });

  it("na Price cabe um imóvel mais caro que no SAC, com a mesma renda", () => {
    const options = { monthlyRate: bp(80), months: 360, downPaymentShare: bp(0) };
    expect(run({ ...options, system: "price" }).price).toBeGreaterThan(run(options).price);
  });

  it("entrada pequena limita o preço antes da renda", () => {
    // Com 20% de entrada, R$ 20.000 só chegam a R$ 100.000.
    expect(run({ downPayment: c(2_000_000) })).toMatchObject({
      price: 10_000_000,
      financed: 8_000_000,
      limitedBy: "downPayment",
    });
    expect(run({ downPayment: c(0) })).toMatchObject({ price: 0, limitedBy: "downPayment" });
    expect(run({ downPayment: c(0), downPaymentShare: bp(0) })).toMatchObject({
      price: 15_000_000,
      limitedBy: "income",
    });
  });

  it("as parcelas que já paga diminuem o que cabe, até sobrar só a entrada", () => {
    expect(run({ otherPayments: c(100_000) })).toMatchObject({
      maxPayment: 200_000,
      price: 20_000_000,
    });
    expect(run({ otherPayments: c(500_000) })).toEqual({
      price: 10_000_000,
      downPayment: 10_000_000,
      financed: 0,
      maxPayment: 0,
      limitedBy: "income",
    });
  });

  it("a parte da renda pode mudar", () => {
    expect(run({ incomeShare: bp(2_000) })).toMatchObject({ maxPayment: 200_000 });
  });

  it("recusa renda, entrada, taxa, prazo e sistema impossíveis", () => {
    expect(() => run({ monthlyIncome: c(0) })).toThrow("A renda deve ser maior que zero.");
    expect(() => run({ downPayment: c(-1) })).toThrow("A entrada deve ser zero ou mais.");
    expect(() => run({ otherPayments: c(-1) })).toThrow(RangeError);
    expect(() => run({ monthlyRate: bp(-1) })).toThrow("A taxa ao mês deve ficar entre");
    expect(() => run({ incomeShare: bp(10_001) })).toThrow("A parte da renda deve ficar entre");
    expect(() => run({ months: 601 })).toThrow("O prazo deve ser um inteiro de 1 a 600 meses.");
    expect(() => run({ system: "outro" as "sac" })).toThrow(RangeError);
  });
});
