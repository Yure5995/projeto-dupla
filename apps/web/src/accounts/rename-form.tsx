"use client";

import { useId, useState, type FormEvent } from "react";
import type { AccountsClient, AccountView } from "./client";
import { accountsCopy as text } from "./copy";
import styles from "./accounts.module.css";

// Renomear uma conta (M2-23, RF-CTA-01): o nome novo vale para a conta toda; a API recusa nome repetido.

export function RenameForm({
  client,
  account,
  onSaved,
  onCancel,
}: {
  client: AccountsClient;
  account: AccountView;
  onSaved: (name: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (name === "") return setError(text.badName);
    setError("");
    setBusy(true);
    const result = await client.rename(account, name);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(name);
  }

  return (
    <form
      className={`${styles.form} ${styles.inline}`}
      method="post"
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      noValidate
    >
      <h3>{text.renameTitle(account.name)}</h3>
      <label htmlFor={id}>{text.renameField}</label>
      <input id={id} name="name" autoComplete="off" defaultValue={account.name} />
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.renameSave}
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}
