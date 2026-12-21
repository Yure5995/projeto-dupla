import type { CivilDate, MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { rumoIndex, rumoIndexCopy, rumoIndexWeights } from "../src/index.js";
import type { RumoIndexInput } from "../src/index.js";

// Índice Rumo (M6-08, RF-IND-01).

const d = (value: string) => value as CivilDate;
const c = (value: number) => value as MoneyCents;

/** Hoje é 18/12/2026; o período vai de 21/11 a 18/12. Tudo em ordem. */
const base: RumoIndexInput = {
  today: d("2026-12-18"),
  trackingSince: d("2026-10-01"),
  entryDays: [d("2026-12-18"), d("2026-12-10"), d("2026-12-03"), d("2026-11-26")],
  budgets: [{ level: "ok" }, { level: "warning" }],
  bills: [
    { dueOn: d("2026-12-10"), paidOn: d("2026-12-09") },
    { dueOn: d("2026-12-05"), paidOn: d("2026-12-05") },
  ],
  forecast: { firstNegative: null },
  goal: { status: "onTrack", monthlyPace: c(100_000) },
};
const index = (extra: Partial<RumoIndexInput> = {}) => rumoIndex({ ...base, ...extra });
const factorOf = (result: ReturnType<typeof rumoIndex>, key: string) =>
  result.factors.find((item) => item.key === key)!;

describe("rumoIndex", () => {
  it("dá 100 quando tudo está em ordem, sem nada a melhorar", () => {
    const result = index();
    expect(result).toMatchObject({
      status: "ready",
      score: 100,
      period: { from: "2026-11-21", to: "2026-12-18" },
    });
    expect(result.factors.map((item) => item.key)).toEqual([
      "recording",
      "bills",
      "budget",
      "forecast",
      "goal",
    ]);
    expect(result.factors.every((item) => item.improve === null)).toBe(true);
  });

  it("os pesos somam 100", () => {
    expect(Object.values(rumoIndexWeights).reduce((sum, weight) => sum + weight, 0)).toBe(100);
  });

  it("conta as semanas com lançamento, de 7 em 7 dias até hoje", () => {
    // Semanas: 12–18/12 (sim), 05–11/12 (não), 28/11–04/12 (sim), 21–27/11 (não).
    const result = index({ entryDays: [d("2026-12-12"), d("2026-12-01"), d("2026-11-01")] });
    expect(factorOf(result, "recording")).toEqual({
      key: "recording",
      weight: 25,
      available: true,
      value: 5_000,
      done: 2,
      total: 4,
      improve: rumoIndexCopy.recording.improve,
    });
    // 25 × 50% + 75 × 100% = 87,5 → 88.
    expect(result).toMatchObject({ status: "ready", score: 88 });
  });

  it("não cobra as semanas de antes de a pessoa começar", () => {
    // Começou em 01/12 (17 dias): só contam 12–18/12, 05–11/12 e 28/11–04/12.
    const result = index({ trackingSince: d("2026-12-01"), entryDays: [d("2026-12-15")] });
    expect(factorOf(result, "recording")).toMatchObject({ done: 1, total: 3, value: 3_333 });
  });

  it("conta como atrasada a conta paga depois do vencimento ou ainda não paga", () => {
    const result = index({
      bills: [
        { dueOn: d("2026-12-10"), paidOn: d("2026-12-11") },
        { dueOn: d("2026-12-01"), paidOn: null },
        { dueOn: d("2026-11-25"), paidOn: d("2026-11-25") },
        { dueOn: d("2026-12-01"), paidOn: d("2026-11-30") },
      ],
    });
    expect(factorOf(result, "bills")).toMatchObject({ done: 2, total: 4, value: 5_000 });
    expect(factorOf(result, "bills").improve).toBe(rumoIndexCopy.bills.improve);
  });

  it("deixa de fora a conta que vence hoje, no futuro ou antes do período", () => {
    const result = index({
      bills: [
        { dueOn: d("2026-12-18"), paidOn: null },
        { dueOn: d("2026-12-25"), paidOn: null },
        { dueOn: d("2026-11-20"), paidOn: null },
      ],
    });
    expect(factorOf(result, "bills")).toMatchObject({
      available: false,
      value: null,
      done: null,
      total: null,
      improve: rumoIndexCopy.bills.missing,
    });
  });

  it("orçamento: só o limite estourado conta contra", () => {
    const result = index({
      budgets: [{ level: "ok" }, { level: "warning" }, { level: "exceeded" }],
    });
    expect(factorOf(result, "budget")).toMatchObject({ done: 2, total: 3, value: 6_666 });
  });

  it("previsão: zero quando o saldo previsto fica negativo", () => {
    const result = index({ forecast: { firstNegative: d("2026-12-28") } });
    expect(factorOf(result, "forecast")).toMatchObject({
      value: 0,
      done: null,
      total: null,
      improve: rumoIndexCopy.forecast.improve,
    });
    expect(result).toMatchObject({ score: 85 });
  });

  it("meta: metade quando atrasa mas aporta, zero quando parou ou não começou", () => {
    const late = index({ goal: { status: "late", monthlyPace: c(50_000) } });
    expect(factorOf(late, "goal")).toMatchObject({
      value: 5_000,
      improve: rumoIndexCopy.goal.late,
    });
    const stopped = index({ goal: { status: "late", monthlyPace: c(0) } });
    expect(factorOf(stopped, "goal").value).toBe(0);
    const never = index({ goal: { status: "late", monthlyPace: null } });
    expect(factorOf(never, "goal").value).toBe(0);
    const start = index({ goal: { status: "noPace", monthlyPace: null } });
    expect(factorOf(start, "goal")).toMatchObject({
      value: 0,
      improve: rumoIndexCopy.goal.start,
    });
    expect(factorOf(index({ goal: { status: "reached", monthlyPace: null } }), "goal").value).toBe(
      10_000,
    );
  });

  it("refaz os pesos entre os fatores com dado", () => {
    // Sem orçamento e sem meta: lançamento 25 (50%), contas 25 (100%), previsão 15 (0%).
    const result = index({
      budgets: [],
      goal: null,
      entryDays: [d("2026-12-12"), d("2026-12-01")],
      forecast: { firstNegative: d("2026-12-20") },
    });
    // (25 × 50% + 25 × 100% + 15 × 0) / 65 = 57,7 → 58.
    expect(result).toMatchObject({ status: "ready", score: 58 });
    expect(factorOf(result, "budget").improve).toBe(rumoIndexCopy.budget.missing);
    expect(factorOf(result, "goal").improve).toBe(rumoIndexCopy.goal.missing);
  });

  it("sem dados suficientes: quem começou há menos de 14 dias", () => {
    expect(index({ trackingSince: d("2026-12-05") })).toMatchObject({
      status: "notEnoughData",
      reason: "tooNew",
    });
    expect(index({ trackingSince: d("2026-12-04") }).status).toBe("ready");
  });

  it("sem dados suficientes: quem ainda não lançou nada", () => {
    const result = index({ trackingSince: null, entryDays: [] });
    expect(result).toMatchObject({ status: "notEnoughData", reason: "tooNew" });
    expect(factorOf(result, "recording")).toMatchObject({
      available: false,
      improve: rumoIndexCopy.recording.improve,
    });
  });

  it("sem dados suficientes: menos de 3 fatores com dado", () => {
    const result = index({ budgets: [], bills: [], goal: null });
    expect(result).toMatchObject({ status: "notEnoughData", reason: "fewFactors" });
    expect(result).not.toHaveProperty("score");
  });

  it("previsão de fora quando não há conta de dinheiro", () => {
    expect(factorOf(index({ forecast: null }), "forecast")).toMatchObject({
      available: false,
      improve: rumoIndexCopy.forecast.missing,
    });
  });

  it("recusa data inválida", () => {
    expect(() => index({ today: d("2026-13-01") })).toThrow();
  });
});
