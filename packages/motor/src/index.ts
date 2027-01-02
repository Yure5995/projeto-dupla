import { civilDateSchema } from "@rumo/tipos";
import type { CivilDate, MoneyCents } from "@rumo/tipos";

export * from "./card-invoice.js";
export * from "./installments.js";
export * from "./revolving-credit.js";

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

export { amountAtRate, roundRatio } from "./rounding.js";

// Preserva os centavos sem converter o valor inteiro para reais em ponto flutuante.
export function formatBRL(amount: MoneyCents): string {
  const cents = BigInt(amount);
  const whole = cents / 100n;
  const fraction = (cents < 0n ? -cents % 100n : cents % 100n).toString().padStart(2, "0");
  const parts = brazilianCurrency.formatToParts(cents < 0n && whole === 0n ? -0 : whole);
  return parts.map((part) => (part.type === "fraction" ? fraction : part.value)).join("");
}

export * from "./financing.js";
export * from "./affordable-property.js";
export * from "./savings.js";
export * from "./recurrence.js";
export * from "./balances.js";
export * from "./month-summary.js";
export * from "./cash-flow.js";
export * from "./cash-flow-what-if.js";
export * from "./budget.js";
export * from "./fuel-choice.js";
export * from "./purchase-items.js";
export * from "./debt-overview.js";
export * from "./consortium.js";
export * from "./cash-or-installments.js";
export * from "./comparator.js";
export * from "./monthly-surplus.js";
export * from "./reserve-runway.js";
export * from "./goal-progress.js";
export * from "./subscriptions.js";
export * from "./reports.js";
export * from "./subscription-detection.js";
export * from "./unusual-bill.js";
export * from "./version.js";
export * from "./work-price.js";
export * from "./rumo-index.js";
export { rumoIndexCopy } from "./rumo-index-copy.js";
