import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate, MoneyCents } from "@rumo/tipos";

export const saoPauloTimeZone = "America/Sao_Paulo";
const saoPauloDate = new Intl.DateTimeFormat("en-US", {
  timeZone: saoPauloTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const brazilianCurrency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// O chamador fornece o instante. O motor nunca consulta o relógio.
export function todayInSaoPaulo(instant: Date): CivilDate {
  const parts = saoPauloDate.formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return civilDateSchema.parse(`${read("year")?.padStart(4, "0")}-${read("month")}-${read("day")}`);
}

// Arredonda para o inteiro mais próximo. Empates se afastam de zero.
export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("O denominador deve ser positivo.");
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const magnitude = remainder < 0n ? -remainder : remainder;
  return magnitude * 2n >= denominator ? quotient + (numerator < 0n ? -1n : 1n) : quotient;
}

export function amountAtRate(amount: MoneyCents, rate: BasisPoints): MoneyCents {
  const rounded = roundRatio(BigInt(amount) * BigInt(rate), 10_000n);
  return moneyCentsSchema.parse(Number(rounded));
}

// Preserva os centavos sem converter o valor inteiro para reais em ponto flutuante.
export function formatBRL(amount: MoneyCents): string {
  const cents = BigInt(amount);
  const whole = cents / 100n;
  const fraction = (cents < 0n ? -cents % 100n : cents % 100n).toString().padStart(2, "0");
  const parts = brazilianCurrency.formatToParts(cents < 0n && whole === 0n ? -0 : whole);
  return parts.map((part) => (part.type === "fraction" ? fraction : part.value)).join("");
}

export * from "./recurrence.js";
export * from "./balances.js";
export * from "./month-summary.js";
export * from "./consortium.js";
export * from "./version.js";
