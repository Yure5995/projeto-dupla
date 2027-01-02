"use client";

import { maxFinancingMonths } from "@rumo/motor";
import { MAX_SAVINGS_MONTHLY_RATE } from "@rumo/tipos";
import { useState, type FormEvent } from "react";
import { parseReais } from "../entries/money";
import type { CompareInput } from "./client";
import { planCopy as text } from "./copy";
import styles from "./plans.module.css";

// Mudar as premissas e recalcular na hora (RF-CMP-07): entrada, prazo, lance e o rendimento de
// "juntar". Campo em branco usa o padrão da API. Nada é salvo: só a conta é refeita.

/** Campo vazio: padrão (undefined). Zero vale (entrada zero). O resto segue o formato de reais. */
function parseMoney(input: string): number | null | undefined {
  return input.trim() === "" ? undefined : parseReais(input);
}

/** "0,50" ou "1" (% ao mês) em pontos-base; de 0 a 3%. */
export function parseMonthlyRate(input: string): number | null {
  const plain = input.trim().replace(/%$/, "").trim();
  if (!/^\d{1,2}(,\d{1,2})?$/.test(plain)) return null;
  const [whole = "0", fraction = ""] = plain.split(",");
  const points = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return points <= MAX_SAVINGS_MONTHLY_RATE ? points : null;
}

function parseWhole(input: string, max: number): number | null {
  if (!/^\d{1,4}$/.test(input.trim())) return null;
  const value = Number(input.trim());
  return value >= 1 && value <= max ? value : null;
}

export function AssumptionsForm({
  busy,
  savedHint,
  rateHint,
  onSubmit,
}: {
  busy: boolean;
  /** O que já está guardado, formatado: é a entrada padrão. */
  savedHint: string;
  /** O rendimento padrão, formatado. */
  rateHint: string;
  onSubmit: (input: CompareInput) => void;
}) {
  const [downPayment, setDownPayment] = useState("");
  const [term, setTerm] = useState("");
  const [rate, setRate] = useState("");
  const [bidMonth, setBidMonth] = useState("");
  const [bidOwn, setBidOwn] = useState("");
  const [bidEmbedded, setBidEmbedded] = useState("");
  const [error, setError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const input: CompareInput = {};
    const down = parseMoney(downPayment);
    if (down === null) return setError(text.badDownPayment);
    if (down !== undefined) input.downPayment = down;
    if (term.trim() !== "") {
      const months = parseWhole(term, maxFinancingMonths);
      if (months === null) return setError(text.badTerm);
      input.termMonths = months;
    }
    if (rate.trim() !== "") {
      const points = parseMonthlyRate(rate);
      if (points === null) return setError(text.badSavingsRate);
      input.savingsRate = points;
    }
    if (bidMonth.trim() !== "" || bidOwn.trim() !== "" || bidEmbedded.trim() !== "") {
      const month = parseWhole(bidMonth, maxFinancingMonths);
      if (bidMonth.trim() !== "" && month === null) return setError(text.badBidMonth);
      const own = parseMoney(bidOwn);
      const embedded = parseMoney(bidEmbedded);
      if (own === null || embedded === null) return setError(text.badBidAmount);
      if (month === null || (own ?? 0) + (embedded ?? 0) === 0) return setError(text.bidIncomplete);
      input.bid = { contemplationMonth: month, ownFunds: own ?? 0, embedded: embedded ?? 0 };
    }
    setError("");
    onSubmit(input);
  }

  function reset() {
    setDownPayment("");
    setTerm("");
    setRate("");
    setBidMonth("");
    setBidOwn("");
    setBidEmbedded("");
    setError("");
    onSubmit({});
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <p className="muted">{text.changeIntro}</p>
      <label htmlFor="plan-down-payment">{text.downPaymentField}</label>
      <input
        id="plan-down-payment"
        inputMode="decimal"
        autoComplete="off"
        aria-describedby="plan-down-payment-hint"
        value={downPayment}
        onChange={(event) => setDownPayment(event.target.value)}
      />
      <small id="plan-down-payment-hint" className="muted">
        {text.downPaymentHint(savedHint)}
      </small>
      <label htmlFor="plan-term">{text.termField}</label>
      <input
        id="plan-term"
        inputMode="numeric"
        autoComplete="off"
        aria-describedby="plan-term-hint"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
      />
      <small id="plan-term-hint" className="muted">
        {text.termHint}
      </small>
      <label htmlFor="plan-savings-rate">{text.savingsRateField}</label>
      <input
        id="plan-savings-rate"
        inputMode="decimal"
        autoComplete="off"
        aria-describedby="plan-savings-rate-hint"
        value={rate}
        onChange={(event) => setRate(event.target.value)}
      />
      <small id="plan-savings-rate-hint" className="muted">
        {text.savingsRateHint(rateHint)}
      </small>
      <fieldset className={styles.bid}>
        <legend>{text.bidLegend}</legend>
        <p className="muted">{text.bidHint}</p>
        <label htmlFor="plan-bid-month">{text.bidMonthField}</label>
        <input
          id="plan-bid-month"
          inputMode="numeric"
          autoComplete="off"
          value={bidMonth}
          onChange={(event) => setBidMonth(event.target.value)}
        />
        <label htmlFor="plan-bid-own">{text.bidOwnField}</label>
        <input
          id="plan-bid-own"
          inputMode="decimal"
          autoComplete="off"
          value={bidOwn}
          onChange={(event) => setBidOwn(event.target.value)}
        />
        <label htmlFor="plan-bid-embedded">{text.bidEmbeddedField}</label>
        <input
          id="plan-bid-embedded"
          inputMode="decimal"
          autoComplete="off"
          value={bidEmbedded}
          onChange={(event) => setBidEmbedded(event.target.value)}
        />
      </fieldset>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.recalculating : text.recalculate}
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={reset}>
          {text.reset}
        </button>
      </div>
    </form>
  );
}
