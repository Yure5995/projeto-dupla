import { civilDateSchema, recurrenceRuleSchema } from "@rumo/tipos";
import type { RecurrenceRule } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import {
  daysInMonth,
  maxOccurrencesPerQuery,
  nthOccurrence,
  occurrencesBetween,
  splitRecurrence,
} from "../src/index.js";

const date = (value: string) => civilDateSchema.parse(value);
const rule = (value: unknown): RecurrenceRule => recurrenceRuleSchema.parse(value);

describe("recorrência", () => {
  it("todo dia 31 cai no último dia dos meses curtos e volta para 31", () => {
    const rent = rule({ frequency: "monthly", interval: 1, startDate: "2027-01-31" });
    expect(occurrencesBetween(rent, date("2027-01-01"), date("2027-05-31"))).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
    ]);
    expect(nthOccurrence(rent, 13)).toBe("2028-02-29");
  });

  it("respeita intervalo, data final e contagem", () => {
    const bimonthly = rule({
      frequency: "monthly",
      interval: 2,
      startDate: "2027-01-15",
      endDate: "2027-07-14",
    });
    expect(occurrencesBetween(bimonthly, date("2027-01-01"), date("2027-12-31"))).toEqual([
      "2027-01-15",
      "2027-03-15",
      "2027-05-15",
    ]);
    const installments = rule({
      frequency: "monthly",
      interval: 1,
      startDate: "2027-11-10",
      count: 3,
    });
    expect(occurrencesBetween(installments, date("2027-01-01"), date("2028-12-31"))).toEqual([
      "2027-11-10",
      "2027-12-10",
      "2028-01-10",
    ]);
  });

  it("gera semanas e anos, inclusive 29 de fevereiro", () => {
    const weekly = rule({ frequency: "weekly", interval: 1, startDate: "2027-12-27" });
    expect(occurrencesBetween(weekly, date("2027-12-28"), date("2028-01-17"))).toEqual([
      "2028-01-03",
      "2028-01-10",
      "2028-01-17",
    ]);
    const birthday = rule({ frequency: "yearly", interval: 1, startDate: "2028-02-29" });
    expect(occurrencesBetween(birthday, date("2028-01-01"), date("2032-12-31"))).toEqual([
      "2028-02-29",
      "2029-02-28",
      "2030-02-28",
      "2031-02-28",
      "2032-02-29",
    ]);
  });

  it("devolve vazio fora do período e barra consultas grandes demais", () => {
    const daily = rule({ frequency: "weekly", interval: 1, startDate: "2027-01-01" });
    expect(occurrencesBetween(daily, date("2026-01-01"), date("2026-12-31"))).toEqual([]);
    expect(occurrencesBetween(daily, date("2027-02-01"), date("2027-01-01"))).toEqual([]);
    expect(() => occurrencesBetween(daily, date("2027-01-01"), date("2060-01-01"))).toThrow(
      RangeError,
    );
    expect(maxOccurrencesPerQuery).toBe(1200);
  });

  it("valida a regra", () => {
    const base = { frequency: "monthly", interval: 1, startDate: "2027-02-28" };
    expect(recurrenceRuleSchema.safeParse({ ...base, interval: 0 }).success).toBe(false);
    expect(recurrenceRuleSchema.safeParse({ ...base, endDate: "2027-02-27" }).success).toBe(false);
    expect(recurrenceRuleSchema.safeParse({ ...base, dayOfMonth: 31 }).success).toBe(true);
    expect(recurrenceRuleSchema.safeParse({ ...base, dayOfMonth: 15 }).success).toBe(false);
    expect(
      recurrenceRuleSchema.safeParse({ ...base, frequency: "weekly", dayOfMonth: 28 }).success,
    ).toBe(false);
    expect(() => nthOccurrence(rule(base), -1)).toThrow(RangeError);
  });

  it("divide em 'esta e as próximas' sem perder o dia 31", () => {
    const rent = rule({ frequency: "monthly", interval: 1, startDate: "2027-01-31", count: 6 });
    const { before, after } = splitRecurrence(rent, date("2027-02-28"));
    expect(before).toEqual({
      frequency: "monthly",
      interval: 1,
      startDate: "2027-01-31",
      count: 1,
    });
    expect(after).toEqual({
      frequency: "monthly",
      interval: 1,
      startDate: "2027-02-28",
      count: 5,
      dayOfMonth: 31,
    });
    expect(occurrencesBetween(after, date("2027-01-01"), date("2027-12-31"))).toEqual([
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
      "2027-06-30",
    ]);
    expect(splitRecurrence(rent, date("2027-01-31")).before).toBeNull();
    expect(() => splitRecurrence(rent, date("2027-02-15"))).toThrow(RangeError);
    expect(() => splitRecurrence(rent, date("2027-07-31"))).toThrow(RangeError);
  });

  it("chega a um período distante sem percorrer as ocorrências antigas", () => {
    const weekly = rule({ frequency: "weekly", interval: 1, startDate: "1977-01-03" });
    expect(occurrencesBetween(weekly, date("2027-01-01"), date("2027-01-15"))).toEqual([
      "2027-01-04",
      "2027-01-11",
    ]);
    const rent = rule({ frequency: "monthly", interval: 3, startDate: "1977-01-31" });
    expect(occurrencesBetween(rent, date("2027-01-01"), date("2027-12-31"))).toEqual([
      "2027-01-31",
      "2027-04-30",
      "2027-07-31",
      "2027-10-31",
    ]);
    const limited = rule({ frequency: "monthly", interval: 1, startDate: "2027-01-31", count: 2 });
    expect(occurrencesBetween(limited, date("2027-03-01"), date("2027-12-31"))).toEqual([]);
    expect(splitRecurrence(rent, date("2027-04-30")).before?.count).toBe(201);
  });

  it("conta os dias do mês", () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2027, 4)).toBe(30);
  });
});
