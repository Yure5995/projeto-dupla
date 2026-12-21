"use client";

import { useState, type FormEvent } from "react";
import { BalanceField, readBalance } from "./balance-field";
import type { AccountsClient, AccountView } from "./client";
import { accountsCopy as text } from "./copy";
import styles from "./accounts.module.css";

// Ajuste de saldo (RF-CTA-04): a pessoa diz quanto o banco mostra e a API grava a diferença.

export function AdjustForm({
  client,
  account,
  onSaved,
  onCancel,
}: {
  client: AccountsClient;
  account: AccountView;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const balance = readBalance(new FormData(event.currentTarget));
    if (balance === null) return setError(text.badBalance);
    setError("");
    setBusy(true);
    const result = await client.adjust(account, balance);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved();
  }

  return (
    <form
      className={`${styles.form} ${styles.inline}`}
      method="post"
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      noValidate
    >
      <h3>{text.adjustTitle(account.name)}</h3>
      <BalanceField label={text.adjustBalance} hint={text.adjustHint} />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.adjustSave}
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}
