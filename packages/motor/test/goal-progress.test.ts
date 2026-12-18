import type { CivilDate, MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { goalProgress } from "../src/index.js";
import type { GoalProgressInput } from "../src/index.js";

// Progresso da meta (M4-08, RF-MET-02, RF-MET-04).

const c = (value: number) => value as MoneyCents;
const d = (value: string) => value as CivilDate;
const put = (date: string, amount: number) => ({ date: d(date), amount: c(amount) });

/** Meta de R$ 20.000 em 15/12/2026, com R$ 1.000 por mês de setembro a novembro. */
const steady = [put("2026-09-10", 100_000), put("2026-10-10", 100_000), put("2026-11-10", 100_000)];
const goal = (extra: Partial<GoalProgressInput> = {}) =>
  goalProgress({
    target: c(2_000_000),
    initial: c(0),
    contributions: steady,
    today: d("2026-12-15"),
    desiredMonth: "2028-04",
    ...extra,
  });

describe("goalProgress", () => {
  it("diz quanto juntou, quanto falta e o mês previsto", () => {
    // Faltam R$ 17.000: dezembro a abril de 2028 são 17 aportes de R$ 1.000.
    expect(goal()).toEqual({
      saved: 300_000,
      remaining: 1_700_000,
      progress: 1_500,
      monthlyPace: 100_000,
      predictedMonth: "2028-04",
      monthsLate: 0,
      status: "onTrack",
    });
  });

  it("avisa quando o ritmo passa do prazo, com os meses de atraso", () => {
    expect(goal({ desiredMonth: "2028-03" })).toMatchObject({ status: "late", monthsLate: 1 });
    expect(goal({ desiredMonth: "2027-04" })).toMatchObject({ status: "late", monthsLate: 12 });
  });

  it("não muda a previsão quando a pessoa faz o aporte de sempre no mês atual", () => {
    const done = goal({ contributions: [...steady, put("2026-12-10", 100_000)] });
    expect(done).toMatchObject({ saved: 400_000, predictedMonth: "2028-04" });
    const half = goal({ contributions: [...steady, put("2026-12-10", 50_000)] });
    expect(half.predictedMonth).toBe("2028-04");
  });

  it("adianta a previsão com um aporte extra no mês atual, sem mudar o ritmo", () => {
    const extra = goal({ contributions: [...steady, put("2026-12-10", 500_000)] });
    // Faltam R$ 12.000, a partir de janeiro.
    expect(extra).toMatchObject({ monthlyPace: 100_000, predictedMonth: "2027-12" });
  });

  it("usa só os 3 últimos meses fechados e conta mês sem aporte como zero", () => {
    const contributions = [put("2026-01-10", 900_000), put("2026-10-10", 90_000)];
    expect(goal({ contributions }).monthlyPace).toBe(30_000);
  });

  it("com menos de 3 meses, conta a partir do primeiro aporte", () => {
    expect(goal({ contributions: [put("2026-11-30", 80_000)] }).monthlyPace).toBe(80_000);
    const two = [put("2026-10-01", 80_000), put("2026-11-30", 40_000)];
    expect(goal({ contributions: two }).monthlyPace).toBe(60_000);
  });

  it("quem começou neste mês usa o que já pôs nele", () => {
    const contributions = [put("2026-12-01", 60_000), put("2026-12-15", 40_000)];
    // Faltam R$ 19.000, a partir de janeiro de 2027.
    expect(goal({ contributions })).toMatchObject({
      monthlyPace: 100_000,
      predictedMonth: "2028-07",
    });
  });

  it("conta o que já estava guardado no total, mas não no ritmo", () => {
    expect(goal({ initial: c(1_000_000) })).toMatchObject({
      saved: 1_300_000,
      monthlyPace: 100_000,
      predictedMonth: "2027-06",
    });
  });

  it("pode chegar lá ainda neste mês", () => {
    expect(goal({ initial: c(1_600_000), desiredMonth: "2026-12" })).toMatchObject({
      predictedMonth: "2026-12",
      status: "onTrack",
    });
  });

  it("sem aporte, não prevê nada e só atrasa se o prazo já passou", () => {
    expect(goal({ contributions: [] })).toEqual({
      saved: 0,
      remaining: 2_000_000,
      progress: 0,
      monthlyPace: null,
      predictedMonth: null,
      monthsLate: null,
      status: "noPace",
    });
    expect(goal({ contributions: [], desiredMonth: "2026-11" }).status).toBe("late");
  });

  it("quem parou de aportar há 3 meses está atrasado, sem previsão", () => {
    expect(goal({ contributions: [put("2026-08-31", 100_000)] })).toMatchObject({
      monthlyPace: 0,
      predictedMonth: null,
      monthsLate: null,
      status: "late",
    });
  });

  it("com a meta completa, não falta nada, mesmo depois do prazo", () => {
    const done = goal({ initial: c(5_000_000), desiredMonth: "2026-01" });
    expect(done).toMatchObject({
      remaining: 0,
      progress: 10_000,
      predictedMonth: null,
      status: "reached",
    });
  });

  it("só mostra 100% quando a meta está completa", () => {
    expect(goal({ initial: c(1_699_999) }).progress).toBe(9_999);
    expect(goal({ initial: c(1_700_000) })).toMatchObject({ progress: 10_000, status: "reached" });
  });

  it("arredonda o ritmo para o centavo e os meses para cima", () => {
    const contributions = [put("2026-09-10", 100), put("2026-10-10", 100), put("2026-11-10", 101)];
    // 301 / 3 = 100,33 → 100. Faltam 101: dezembro põe 100 e janeiro completa.
    expect(goal({ target: c(402), contributions })).toMatchObject({
      monthlyPace: 100,
      predictedMonth: "2027-01",
    });
  });

  it("deixa de fora o aporte com data depois de hoje", () => {
    expect(goal({ contributions: [...steady, put("2026-12-16", 500_000)] })).toEqual(goal());
    expect(goal({ contributions: [put("2026-12-16", 500_000)] }).status).toBe("noPace");
  });

  it("vai até 600 meses; depois disso não prevê", () => {
    const contributions = [put("2026-11-10", 100)];
    // Dezembro põe 100 e restam 600 aportes de 100.
    expect(goal({ target: c(60_200), contributions })).toMatchObject({
      predictedMonth: "2076-12",
      status: "late",
    });
    expect(goal({ target: c(60_201), contributions })).toMatchObject({
      predictedMonth: null,
      monthsLate: null,
      status: "late",
    });
  });

  it("não depende da ordem dos aportes", () => {
    expect(goal({ contributions: [...steady].reverse() })).toEqual(goal());
  });

  it("recusa valores e datas inválidos", () => {
    expect(() => goal({ target: c(0) })).toThrow(RangeError);
    expect(() => goal({ target: c(10.5) })).toThrow(RangeError);
    expect(() => goal({ initial: c(-1) })).toThrow(RangeError);
    expect(() => goal({ contributions: [put("2026-11-10", 0)] })).toThrow(RangeError);
    expect(() => goal({ contributions: [put("2026-11-10", -100)] })).toThrow(RangeError);
    expect(() => goal({ desiredMonth: "2028-13" })).toThrow(RangeError);
    expect(() => goal({ today: d("2026-02-30") })).toThrow();
    const max = Number.MAX_SAFE_INTEGER;
    expect(() => goal({ initial: c(max) })).toThrow("grande demais");
  });
});
