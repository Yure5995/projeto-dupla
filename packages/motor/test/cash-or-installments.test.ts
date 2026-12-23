import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { cashOrInstallments, saveUntil } from "../src/index.js";
import type { CashOrInstallmentsInput } from "../src/index.js";

const c = (value: number) => value as MoneyCents;
const bp = (value: number) => value as BasisPoints;

// R$ 1.000 em 10 vezes, com 1% ao mês. Valor de hoje: R$ 100 × (1 − 1,01^−10) ÷ 0,01 = R$ 947,13.
const run = (cashPrice: number, extra: Partial<CashOrInstallmentsInput> = {}) =>
  cashOrInstallments({
    cashPrice: c(cashPrice),
    installmentTotal: c(100_000),
    count: 10,
    monthlyRate: bp(100),
    ...extra,
  });

describe("à vista ou parcelado (RF-IDE-10)", () => {
  it("desconto maior que o rendimento: à vista", () => {
    expect(run(90_000)).toEqual({
      better: "cash",
      savings: 4_713,
      installmentsToday: 94_713,
      discount: 10_000,
    });
  });

  it("desconto pequeno ou nenhum: parcelado", () => {
    expect(run(97_000)).toMatchObject({ better: "installments", savings: 2_287, discount: 3_000 });
    expect(run(100_000)).toMatchObject({ better: "installments", savings: 5_287, discount: 0 });
  });

  it("no ponto de equilíbrio, tanto faz", () => {
    expect(run(94_713)).toMatchObject({ better: "same", savings: 0 });
  });

  it("sem rendimento, compara só os totais", () => {
    expect(run(100_000, { monthlyRate: bp(0) })).toMatchObject({ better: "same" });
    expect(run(99_999, { monthlyRate: bp(0) })).toMatchObject({ better: "cash", savings: 1 });
  });

  it("1ª parcela na hora deixa menos tempo para render", () => {
    // Cada parcela um mês antes: R$ 947,13 × 1,01 = R$ 956,60.
    expect(run(90_000, { firstPaymentIn: 0 }).installmentsToday).toBe(95_660);
    // Uma parcela só, na hora, é o mesmo que pagar à vista.
    expect(run(100_000, { count: 1, firstPaymentIn: 0 })).toMatchObject({ better: "same" });
  });

  it("parcelado mais barato que à vista dá desconto negativo", () => {
    expect(run(110_000)).toMatchObject({ better: "installments", discount: -10_000 });
  });

  it("guardar o valor de hoje das parcelas rende o bastante para pagar todas", () => {
    // Confere pelo outro lado: o valor de hoje, rendendo 10 meses, é o que as parcelas renderiam.
    const grow = (initial: number, monthlyDeposit: number) =>
      saveUntil({
        target: c(Number.MAX_SAFE_INTEGER),
        initial: c(initial),
        monthlyDeposit: c(monthlyDeposit),
        monthlyRate: bp(100),
      }).rows[9]!.balance;
    expect(Math.abs(grow(94_713, 0) - grow(0, 10_000))).toBeLessThanOrEqual(5);
  });

  it("recusa preço, taxa, parcelas e 1ª parcela impossíveis", () => {
    expect(() => run(0)).toThrow("O preço à vista deve ser maior que zero.");
    expect(() => run(100, { monthlyRate: bp(-1) })).toThrow("O rendimento ao mês deve ficar entre");
    expect(() => run(100, { count: 100 })).toThrow(RangeError);
    expect(() => run(100, { firstPaymentIn: 2 as 1 })).toThrow("A 1ª parcela deve ser na hora");
  });
});
