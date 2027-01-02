"use client";

import { affordableProperty, formatBRL } from "@rumo/motor";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { parseCents, parseReais } from "../entries/money";
import { Calculator, type Outcome } from "./calculator";
import { calculatorsCopy } from "./copy";
import { wholeUpTo } from "./parse";

const text = calculatorsCopy.property;

function compute(read: (name: string) => string): Outcome {
  const income = parseCents(read("income"));
  const downPayment = parseReais(read("downPayment"));
  const other = read("other").trim() === "" ? 0 : parseReais(read("other"));
  const rate = parseReais(read("rate"));
  const months = wholeUpTo(read("months"), 600);
  if (income === null) return { error: text.badIncome };
  if (downPayment === null) return { error: text.badDownPayment };
  if (other === null) return { error: text.badOther };
  if (rate === null || rate > 10_000) return { error: text.badRate };
  if (months === null) return { error: text.badMonths };
  const result = affordableProperty({
    monthlyIncome: moneyCentsSchema.parse(income),
    downPayment: moneyCentsSchema.parse(downPayment),
    otherPayments: moneyCentsSchema.parse(other),
    monthlyRate: basisPointsSchema.parse(rate),
    months,
    system: read("system") === "sac" ? "sac" : "price",
  });
  return {
    lines: [
      text.result(formatBRL(result.price)),
      text.financed(formatBRL(result.financed), formatBRL(result.downPayment)),
      text.payment(formatBRL(result.maxPayment)),
      result.limitedBy === "income" ? text.byIncome : text.byDownPayment,
      text.assumes,
    ],
  };
}

/** Até quanto posso pagar num imóvel (RF-IDE-51). A conta é do motor. */
export function PropertyCalculator() {
  return (
    <Calculator title={text.title} compute={compute}>
      <label>
        {text.income}
        <input name="income" inputMode="decimal" placeholder="R$ 5.000,00" />
      </label>
      <label>
        {text.downPayment}
        <input name="downPayment" inputMode="decimal" placeholder="R$ 60.000,00" />
      </label>
      <label>
        {text.other}
        <input name="other" inputMode="decimal" />
      </label>
      <label>
        {text.rate}
        <input name="rate" inputMode="decimal" placeholder="0,90" />
      </label>
      <small>{text.rateHint}</small>
      <label>
        {text.months}
        <input name="months" inputMode="numeric" placeholder="360" />
      </label>
      <label>
        {text.system}
        <select name="system" defaultValue="price">
          <option value="price">{text.price}</option>
          <option value="sac">{text.sac}</option>
        </select>
      </label>
    </Calculator>
  );
}
