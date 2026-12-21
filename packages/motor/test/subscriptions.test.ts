import { civilDateSchema, recurrenceRuleSchema } from "@rumo/tipos";
import type { MoneyCents, RecurrenceRule } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { subscriptionTotals } from "../src/index.js";

// Total das assinaturas por mês e por ano (M3-27, RF-ASS-01).

const date = (value: string) => civilDateSchema.parse(value);
const rule = (value: unknown): RecurrenceRule => recurrenceRuleSchema.parse(value);
const c = (value: number) => value as MoneyCents;

const streaming = {
  rule: rule({ frequency: "monthly", interval: 1, startDate: "2026-11-10" }),
  amount: c(3_990),
};
const software = {
  rule: rule({ frequency: "yearly", interval: 1, startDate: "2026-03-01" }),
  amount: c(12_000),
};

describe("total das assinaturas", () => {
  it("soma os próximos 12 meses e divide o ano por 12", () => {
    const result = subscriptionTotals([streaming, software], date("2026-12-18"));
    expect(result.from).toBe("2026-12-18");
    expect(result.to).toBe("2027-12-17");
    expect(result.items).toEqual([
      { yearly: 47_880, monthly: 3_990 },
      { yearly: 12_000, monthly: 1_000 },
    ]);
    expect(result.yearly).toBe(59_880);
    expect(result.monthly).toBe(4_990);
  });

  it("o total por mês sai do total do ano, sem somar arredondamentos", () => {
    const yearly = (amount: number) => ({
      rule: rule({ frequency: "yearly", interval: 1, startDate: "2027-01-05" }),
      amount: c(amount),
    });
    // 1,00 ÷ 12 = 0,0833… → 8 centavos cada; os três juntos: 3,00 ÷ 12 = 25 centavos.
    const result = subscriptionTotals([yearly(100), yearly(100), yearly(100)], date("2026-12-18"));
    expect(result.items.map((item) => item.monthly)).toEqual([8, 8, 8]);
    expect(result.monthly).toBe(25);
  });

  it("respeita a data final e a quantidade de vezes", () => {
    const ending = {
      rule: rule({
        frequency: "monthly",
        interval: 1,
        startDate: "2026-12-20",
        endDate: "2027-02-20",
      }),
      amount: c(1_000),
    };
    const counted = {
      rule: rule({ frequency: "monthly", interval: 1, startDate: "2026-10-01", count: 4 }),
      amount: c(1_000),
    };
    const result = subscriptionTotals([ending, counted], date("2026-12-18"));
    // Dez, jan e fev; e só a 4ª vez (01/01) ainda está por vir.
    expect(result.items.map((item) => item.yearly)).toEqual([3_000, 1_000]);
  });

  it("semanal conta as semanas que cabem no ano, e a cada 2 meses, 6 vezes", () => {
    const gym = {
      rule: rule({ frequency: "weekly", interval: 1, startDate: "2026-12-18" }),
      amount: c(2_500),
    };
    const bimonthly = {
      rule: rule({ frequency: "monthly", interval: 2, startDate: "2026-12-20" }),
      amount: c(6_000),
    };
    const result = subscriptionTotals([gym, bimonthly], date("2026-12-18"));
    expect(result.items).toEqual([
      // De 18/12 a 17/12: 365 dias, 53 sextas-feiras.
      { yearly: 53 * 2_500, monthly: Math.round((53 * 2_500) / 12) },
      { yearly: 36_000, monthly: 3_000 },
    ]);
  });

  it("começar em 29/02 vai até 27/02 do ano seguinte", () => {
    expect(subscriptionTotals([], date("2028-02-29"))).toEqual({
      from: "2028-02-29",
      to: "2029-02-27",
      items: [],
      yearly: 0,
      monthly: 0,
    });
  });

  it("recusa valor negativo ou quebrado", () => {
    expect(() => subscriptionTotals([{ ...streaming, amount: c(-1) }], date("2026-12-18"))).toThrow(
      RangeError,
    );
    expect(() =>
      subscriptionTotals([{ ...streaming, amount: c(1.5) }], date("2026-12-18")),
    ).toThrow(RangeError);
  });
});
