"use client";

import { useId, useState, type FormEvent } from "react";
import { BalanceField, readBalance } from "./balance-field";
import { ACCOUNT_KINDS, type AccountKind, type AccountsClient } from "./client";
import { accountsCopy as text } from "./copy";
import styles from "./accounts.module.css";

// Cadastro de conta com saldo inicial (RF-CTA-01).

export function AccountForm({
  client,
  today,
  onCreated,
}: {
  client: AccountsClient;
  today: string;
  onCreated: (name: string) => void;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const openingBalance = readBalance(data);
    const openingDate = String(data.get("date") ?? "");
    if (!name) return setError(text.badName);
    if (openingBalance === null) return setError(text.badBalance);
    if (!openingDate || openingDate > today) return setError(text.badDate);
    setError("");
    setBusy(true);
    const result = await client.create({
      kind: data.get("kind") as AccountKind,
      name,
      openingBalance,
      openingDate,
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    form.reset();
    onCreated(result.value.name);
  }

  return (
    <form
      className={styles.form}
      method="post"
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      noValidate
    >
      <label htmlFor={`${id}-kind`}>{text.kind}</label>
      <select id={`${id}-kind`} name="kind">
        {ACCOUNT_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {text.kinds[kind]}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-name`}>{text.name}</label>
      <input
        id={`${id}-name`}
        name="name"
        maxLength={80}
        autoComplete="off"
        placeholder={text.namePlaceholder}
      />
      <BalanceField label={text.openingBalance} />
      <label htmlFor={`${id}-date`}>{text.openingDate}</label>
      <input id={`${id}-date`} name="date" type="date" max={today} defaultValue={today} />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={styles.primary} disabled={busy}>
        {busy ? text.saving : text.add}
      </button>
    </form>
  );
}
