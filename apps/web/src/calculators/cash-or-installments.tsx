"use client";

import { cashOrInstallments, formatBRL } from "@rumo/motor";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { parseCents, parseReais } from "../entries/money";
import { Calculator, type Outcome } from "./calculator";
import { calculatorsCopy } from "./copy";
import { wholeUpTo } from "./parse";

const text = calculatorsCopy.installments;

function compute(read: (name: string) => string): Outcome {
  const cashPrice = parseCents(read("cashPrice"));
  const payment = parseCents(read("payment"));
  const count = wholeUpTo(read("count"), 99);
  // "0,50" (%) vira 50 pontos-base: a mesma leitura de duas casas do dinheiro.
  const rate = read("rate").trim() === "" ? 0 : parseReais(read("rate"));
  if (cashPrice === null) return { error: text.badCashPrice };
  if (payment === null) return { error: text.badPayment };
  if (count === null) return { error: text.badCount };
  if (rate === null || rate > 10_000) return { error: text.badRate };
  const result = cashOrInstallments({
    cashPrice: moneyCentsSchema.parse(cashPrice),
    installmentTotal: moneyCentsSchema.parse(payment * count),
    count,
    monthlyRate: basisPointsSchema.parse(rate),
    firstPaymentIn: read("first") === "now" ? 0 : 1,
  });
  const savings = formatBRL(result.savings);
  const answer =
    result.better === "same"
      ? text.same
      : result.better === "cash"
        ? text.cash(savings)
        : text.parts(savings);
  return { lines: [answer, text.today(formatBRL(result.installmentsToday)), text.assumes] };
}

/** À vista ou parcelado (RF-IDE-10). A conta é do motor. */
export function CashOrInstallmentsCalculator() {
  return (
    <Calculator title={text.title} compute={compute}>
      <label>
        {text.cashPrice}
        <input name="cashPrice" inputMode="decimal" placeholder="R$ 900,00" />
      </label>
      <label>
        {text.payment}
        <input name="payment" inputMode="decimal" placeholder="R$ 100,00" />
      </label>
      <label>
        {text.count}
        <input name="count" inputMode="numeric" placeholder="10" />
      </label>
      <label>
        {text.rate}
        <input name="rate" inputMode="decimal" />
      </label>
      <small>{text.rateHint}</small>
      <label>
        {text.first}
        <select name="first" defaultValue="next">
          <option value="next">{text.nextMonth}</option>
          <option value="now">{text.now}</option>
        </select>
      </label>
    </Calculator>
  );
}
