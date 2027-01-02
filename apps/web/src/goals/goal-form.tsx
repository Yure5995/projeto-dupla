"use client";

import { maxGoalMonths } from "@rumo/motor";
import { CreateGoalBody } from "@rumo/tipos";
import { useState, type FormEvent } from "react";
import { addMonths, centsToInput, parseCents, parseReais } from "../entries/money";
import { goalKinds, type GoalKind, type GoalView, type NewGoal } from "./client";
import { goalCopy as text } from "./copy";
import styles from "./goal.module.css";

// Formulário da meta (RF-MET-01): criar ou mudar o tipo do bem, o valor, o que já tem guardado e o prazo.

/** Campo vazio ou zero é "nada guardado"; o resto segue o formato de reais dos outros formulários. */
function parseInitial(input: string): number | null {
  return input.trim() ? parseReais(input) : 0;
}

export function GoalForm({
  today,
  goal,
  busy,
  onSubmit,
  onCancel,
}: {
  today: string;
  /** A meta atual, para mudar. Sem ela, o formulário cria. */
  goal?: GoalView;
  busy: boolean;
  /** Devolve a frase do erro, ou null quando deu certo. */
  onSubmit: (input: NewGoal) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? "car");
  const [target, setTarget] = useState(goal ? centsToInput(goal.target) : "");
  const [initial, setInitial] = useState(
    goal && goal.initial > 0 ? centsToInput(goal.initial) : "",
  );
  const [month, setMonth] = useState(goal?.desiredMonth ?? "");
  const [error, setError] = useState("");
  const prefix = goal ? "goal-edit" : "goal-new";
  const thisMonth = today.slice(0, 7);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const targetCents = parseCents(target);
    if (targetCents === null) return setError(text.badTarget);
    const initialCents = parseInitial(initial);
    if (initialCents === null) return setError(text.badInitial);
    if (!CreateGoalBody.shape.desiredMonth.safeParse(month).success) return setError(text.badMonth);
    setError("");
    const problem = await onSubmit({
      kind,
      target: targetCents,
      initial: initialCents,
      desiredMonth: month,
    });
    if (problem) setError(problem);
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <fieldset className={styles.kinds}>
        <legend>{text.kindLegend}</legend>
        {goalKinds.map((option) => (
          <label key={option} className={styles.kind}>
            <input
              type="radio"
              name={`${prefix}-kind`}
              value={option}
              checked={kind === option}
              onChange={() => setKind(option)}
            />
            {text.kinds[option]}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`${prefix}-target`}>{text.target}</label>
      <input
        id={`${prefix}-target`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="85.000,00"
        value={target}
        onChange={(event) => setTarget(event.target.value)}
      />
      <label htmlFor={`${prefix}-initial`}>{text.initial}</label>
      <input
        id={`${prefix}-initial`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        aria-describedby={`${prefix}-initial-hint`}
        value={initial}
        onChange={(event) => setInitial(event.target.value)}
      />
      <small id={`${prefix}-initial-hint`} className="muted">
        {text.initialHint}
      </small>
      <label htmlFor={`${prefix}-month`}>{text.desiredMonth}</label>
      <input
        id={`${prefix}-month`}
        type="month"
        placeholder="AAAA-MM"
        min={goal && goal.desiredMonth < thisMonth ? goal.desiredMonth : thisMonth}
        max={addMonths(thisMonth, maxGoalMonths)}
        aria-describedby={`${prefix}-month-hint`}
        value={month}
        onChange={(event) => setMonth(event.target.value)}
      />
      <small id={`${prefix}-month-hint`} className="muted">
        {text.desiredMonthHint}
      </small>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {goal ? (busy ? text.saving : text.save) : busy ? text.creating : text.create}
        </button>
        {onCancel && (
          <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>
            {text.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
