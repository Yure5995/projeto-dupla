import type { MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { workPrice } from "../src/index.js";

const c = (value: number) => value as MoneyCents;
// R$ 5.200 por mês, 8 horas por dia, 5 dias por semana: 2.080 horas por ano e R$ 30 por hora.
const run = (price: number, extra: Partial<Parameters<typeof workPrice>[0]> = {}) =>
  workPrice({
    price: c(price),
    monthlyIncome: c(520_000),
    hoursPerDay: 8,
    daysPerWeek: 5,
    ...extra,
  });

describe("preço em horas de trabalho (RF-IDE-60)", () => {
  it("um tênis de R$ 720 custa 3 dias", () => {
    expect(run(72_000)).toEqual({ hourlyIncome: 3_000, days: 3, hours: 0, minutes: 0 });
  });

  it("abaixo de um dia, mostra horas e minutos", () => {
    expect(run(4_500)).toMatchObject({ days: 0, hours: 1, minutes: 30 });
    expect(run(50)).toMatchObject({ days: 0, hours: 0, minutes: 1 });
    expect(run(1)).toMatchObject({ days: 0, hours: 0, minutes: 0 });
  });

  it("a partir de um dia, arredonda para a hora e vira o dia quando completa", () => {
    // 10 horas e 20 minutos: 1 dia e 2 horas.
    expect(run(31_000)).toMatchObject({ days: 1, hours: 2, minutes: 0 });
    // 15 horas e 40 minutos arredondam para 16 horas: 2 dias, e não "1 dia e 8 horas".
    expect(run(47_000)).toMatchObject({ days: 2, hours: 0, minutes: 0 });
    // 7 horas, 59 minutos e 59 segundos já é um dia.
    expect(run(23_999)).toMatchObject({ days: 1, hours: 0, minutes: 0 });
  });

  it("trabalhar menos horas com a mesma renda deixa o preço mais barato em horas", () => {
    expect(run(72_000, { hoursPerDay: 4 })).toEqual({
      hourlyIncome: 6_000,
      days: 3,
      hours: 0,
      minutes: 0,
    });
    expect(run(72_000, { daysPerWeek: 6 })).toMatchObject({ days: 3, hours: 5 });
  });

  it("calcula pela renda, sem o erro do valor da hora arredondado", () => {
    // R$ 1.621 por mês, 44 horas não cabem em dias iguais: 8 horas em 6 dias.
    const result = run(162_100, { monthlyIncome: c(162_100), daysPerWeek: 6 });
    // Um mês de renda é um mês de trabalho: 26 dias (6 × 52 ÷ 12).
    expect(result).toEqual({ hourlyIncome: 779, days: 26, hours: 0, minutes: 0 });
  });

  it("recusa preço, renda e jornada impossíveis", () => {
    expect(() => run(0)).toThrow("O preço deve ser maior que zero.");
    expect(() => run(100, { monthlyIncome: c(0) })).toThrow("A renda deve ser maior que zero.");
    expect(() => run(100, { hoursPerDay: 25 })).toThrow("As horas por dia devem ser de 1 a 24.");
    expect(() => run(100, { hoursPerDay: 7.5 })).toThrow(RangeError);
    expect(() => run(100, { daysPerWeek: 8 })).toThrow("Os dias por semana devem ser de 1 a 7.");
  });
});
