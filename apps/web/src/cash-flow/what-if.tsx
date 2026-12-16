"use client";

import { useId, useState, type FormEvent } from "react";
import { parseCents } from "../entries/money";
import { cashFlowCopy } from "./copy";
import styles from "./cash-flow.module.css";

// Formulário do "e se" (M3-08, RF-FLX-05): um gasto extra ou uma entrada a mais num dia da previsão.
// Não grava nada: devolve a mudança para a tela simular com o motor.

const text = cashFlowCopy.whatIf;

export interface WhatIfChange {
  date: string;
  /** Centavos com sinal: positivo entra, negativo sai. */
  amount: number;
}

export function WhatIfForm({
  first,
  last,
  active,
  onSimulate,
  onClear,
}: {
  first: string;
  last: string;
  active: boolean;
  onSimulate: (change: WhatIfChange) => void;
  onClear: () => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<"expense" | "income">("expense");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(first);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = parseCents(value);
    if (cents === null) return setError(text.badValue);
    if (!date || date < first || date > last) return setError(text.badDate);
    setError("");
    onSimulate({ date, amount: kind === "expense" ? -cents : cents });
  }

  function clear() {
    setValue("");
    setDate(first);
    setError("");
    onClear();
  }

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <p>{text.hint}</p>
      <fieldset className={styles.kinds}>
        <legend>{text.kind}</legend>
        {(["expense", "income"] as const).map((option) => (
          <label key={option}>
            <input
              type="radio"
              name={`${id}-kind`}
              value={option}
              checked={kind === option}
              onChange={() => setKind(option)}
            />
            {text.kinds[option]}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`${id}-value`}>{text.value}</label>
      <input
        id={`${id}-value`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={error === text.badValue}
      />
      <label htmlFor={`${id}-date`}>{text.date}</label>
      <input
        id={`${id}-date`}
        type="date"
        min={first}
        max={last}
        value={date}
        onChange={(event) => setDate(event.target.value)}
        aria-invalid={error === text.badDate}
      />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary}>
          {text.simulate}
        </button>
        {active && (
          <button type="button" className={styles.button} onClick={clear}>
            {text.clear}
          </button>
        )}
      </div>
    </form>
  );
}
