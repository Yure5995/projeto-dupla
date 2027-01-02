"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Card } from "../components";
import { calculatorsCopy } from "./copy";
import styles from "./calculators.module.css";

/** O texto do erro, ou as frases do resultado: a primeira é a resposta. */
export type Outcome = { error: string } | { lines: string[] };

/** O que as três calculadoras têm em comum: o formulário, o erro e o resultado, que some ao mexer. */
export function Calculator({
  title,
  compute,
  children,
}: {
  title: string;
  compute: (read: (name: string) => string) => Outcome;
  children: ReactNode;
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const id = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      setOutcome(compute((name) => String(data.get(name) ?? "")));
    } catch (error) {
      // O motor recusa o que passa dos limites dele, com uma frase em português.
      if (!(error instanceof RangeError)) throw error;
      setOutcome({ error: error.message });
    }
  }

  return (
    <Card title={title}>
      <form
        className={`auth-form ${styles.form}`}
        aria-label={title}
        method="post"
        noValidate
        onSubmit={submit}
        onInput={() => setOutcome(null)}
        aria-describedby={id}
      >
        {children}
        <button type="submit" className="auth-link">
          {calculatorsCopy.submit}
        </button>
      </form>
      <div id={id} aria-live="polite">
        {outcome && "error" in outcome && <p className={styles.error}>{outcome.error}</p>}
        {outcome &&
          "lines" in outcome &&
          outcome.lines.map((line, index) => (
            <p key={line} className={index === 0 ? styles.answer : "muted"}>
              {line}
            </p>
          ))}
      </div>
    </Card>
  );
}
