import { moneyCentsSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

// Preço em horas de trabalho (RF-IDE-60): "esse tênis custa 3 dias seus".
// Um mês tem 52 semanas ÷ 12. A renda do mês dividida pelas horas desse mês dá o valor da hora.

const weeksPerYear = 52n;
const monthsPerYear = 12n;
const minutesPerHour = 60n;

export type WorkPriceInput = {
  price: MoneyCents;
  // Quanto a pessoa recebe por mês.
  monthlyIncome: MoneyCents;
  // Horas inteiras de um dia de trabalho, de 1 a 24.
  hoursPerDay: number;
  // Dias de trabalho por semana, de 1 a 7.
  daysPerWeek: number;
};

export type WorkPrice = {
  // Quanto a pessoa ganha por hora, arredondado para o centavo.
  hourlyIncome: MoneyCents;
  // O preço em dias de trabalho, horas e minutos. A partir de um dia, arredonda para a hora mais
  // próxima e `minutes` é zero; abaixo de um dia, arredonda para o minuto.
  days: number;
  hours: number;
  minutes: number;
};

function positive(value: number, message: string): bigint {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(message);
  return BigInt(value);
}

/** Quanto tempo de trabalho paga o preço, com a renda e a jornada da pessoa. */
export function workPrice(input: WorkPriceInput): WorkPrice {
  const price = positive(input.price, "O preço deve ser maior que zero.");
  const income = positive(input.monthlyIncome, "A renda deve ser maior que zero.");
  const hoursPerDay = positive(input.hoursPerDay, "As horas por dia devem ser de 1 a 24.");
  const daysPerWeek = positive(input.daysPerWeek, "Os dias por semana devem ser de 1 a 7.");
  if (hoursPerDay > 24n) throw new RangeError("As horas por dia devem ser de 1 a 24.");
  if (daysPerWeek > 7n) throw new RangeError("Os dias por semana devem ser de 1 a 7.");

  const yearlyIncome = income * monthsPerYear;
  const yearlyHours = hoursPerDay * daysPerWeek * weeksPerYear;
  const hourlyIncome = moneyCentsSchema.parse(Number(roundRatio(yearlyIncome, yearlyHours)));

  // Sai da renda, e não do valor da hora já arredondado, para não acumular erro.
  const minutes = roundRatio(price * yearlyHours * minutesPerHour, yearlyIncome);
  if (minutes < hoursPerDay * minutesPerHour) {
    return {
      hourlyIncome,
      days: 0,
      hours: Number(minutes / minutesPerHour),
      minutes: Number(minutes % minutesPerHour),
    };
  }
  const hours = roundRatio(price * yearlyHours, yearlyIncome);
  return {
    hourlyIncome,
    days: Number(hours / hoursPerDay),
    hours: Number(hours % hoursPerDay),
    minutes: 0,
  };
}
