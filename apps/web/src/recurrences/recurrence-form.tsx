"use client";

import { useId, useState, type FormEvent } from "react";
import type { AccountOption, CategoryOption } from "../entries/client";
import { brDate, parseCents } from "../entries/money";
import type { NewRecurrence, RecurrencesClient, RecurrenceView } from "./client";
import { recurrencesCopy as text } from "./copy";
import styles from "./recurrences.module.css";
import { TemplateFields } from "./template-fields";

// Cadastrar uma conta recorrente (RF-LAN-06): o que se repete, de quanto em quanto tempo e até quando.

type Kind = "expense" | "income";
type End = keyof typeof text.ends;

const MAX_COUNT = 1200;

export function RecurrenceForm({
  client,
  accounts,
  categories,
  today,
  onSaved,
}: {
  client: RecurrencesClient;
  accounts: AccountOption[];
  categories: CategoryOption[];
  today: string;
  onSaved: (recurrence: RecurrenceView) => void;
}) {
  const id = useId();
  const [kind, setKind] = useState<Kind>("expense");
  const [end, setEnd] = useState<End>("never");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // A lista da API só mostra conta com data nos próximos 12 meses: mais longe que isso, ela sumiria.
  const maxStart = `${Number(today.slice(0, 4)) + 1}${today.slice(4, 8)}${today.slice(8) === "29" ? "28" : today.slice(8)}`;

  if (accounts.length === 0) return <p>{text.noAccounts}</p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const amount = parseCents(field("amount"));
    if (amount === null) return setError(text.badAmount);
    const startDate = field("startDate");
    if (!startDate) return setError(text.badDate);
    if (startDate > maxStart) return setError(text.farDate(brDate(maxStart)));
    const endDate = field("endDate");
    if (end === "date" && (!endDate || endDate < startDate)) return setError(text.badEndDate);
    const count = Number(field("count"));
    if (end === "count" && !(Number.isInteger(count) && count >= 1 && count <= MAX_COUNT))
      return setError(text.badCount);
    const [frequency, interval] = field("frequency").split("-") as [
      NewRecurrence["frequency"],
      string,
    ];

    setBusy(true);
    const result = await client.create({
      kind,
      amount,
      accountId: field("accountId"),
      ...(field("categoryId") ? { categoryId: field("categoryId") } : {}),
      ...(field("description") ? { description: field("description") } : {}),
      ...(kind === "expense" && data.get("isSubscription") === "on"
        ? { isSubscription: true }
        : {}),
      frequency,
      interval: Number(interval),
      startDate,
      ...(end === "date" ? { endDate } : {}),
      ...(end === "count" ? { count } : {}),
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(result.value);
  }

  return (
    <form
      className={`auth-form ${styles.form}`}
      method="post"
      noValidate
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <fieldset className={styles.choices}>
        <legend>{text.kind}</legend>
        {(["expense", "income"] as const).map((option) => (
          <label key={option} className={styles.choice}>
            <input
              type="radio"
              name="kind"
              value={option}
              checked={kind === option}
              onChange={() => setKind(option)}
            />
            {text.kinds[option]}
          </label>
        ))}
      </fieldset>
      <TemplateFields
        kind={kind}
        accounts={accounts}
        categories={categories}
        amountHintId={`${id}-amount-hint`}
      />
      {kind === "expense" && (
        <label className={styles.choice}>
          <input type="checkbox" name="isSubscription" />
          {text.isSubscription}
        </label>
      )}
      <label>
        {text.frequency}
        <select name="frequency" defaultValue="monthly-1">
          {Object.entries(text.frequencies).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        {text.startDate}
        <input
          name="startDate"
          type="date"
          required
          max={maxStart}
          defaultValue={today}
          aria-describedby={`${id}-start-hint`}
        />
      </label>
      <small id={`${id}-start-hint`}>{text.startHint}</small>
      <label>
        {text.end}
        <select name="end" value={end} onChange={(event) => setEnd(event.target.value as End)}>
          {Object.entries(text.ends).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {end === "date" && (
        <label>
          {text.endDate}
          <input name="endDate" type="date" required />
        </label>
      )}
      {end === "count" && (
        <label>
          {text.count}
          <input name="count" type="number" inputMode="numeric" min={1} max={MAX_COUNT} required />
        </label>
      )}
      {error && (
        <p id={`${id}-error`} className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.save}
        </button>
      </div>
    </form>
  );
}
