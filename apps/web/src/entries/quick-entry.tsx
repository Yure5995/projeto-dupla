"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { QuickPurchase } from "../cards/quick-purchase";
import { Card } from "../components";
import { entriesClient, type AccountOption, type CategoryOption, type TagOption } from "./client";
import { entriesCopy as text } from "./copy";
import { EntryForm } from "./entry-form";
import styles from "./entries.module.css";
import { parseCents } from "./money";

type Mode = "basic" | "transfer" | "card";

const modes: { mode: Mode; label: string }[] = [
  { mode: "basic", label: text.basicKinds },
  { mode: "transfer", label: text.kinds.transfer },
  { mode: "card", label: text.cardPurchase },
];

export function QuickEntry() {
  const [today] = useState(() => todayInSaoPaulo(new Date()));
  const [client] = useState(() => entriesClient(today));
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [tags, setTags] = useState<TagOption[]>([]);
  const [mode, setMode] = useState<Mode>("basic");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    void Promise.all([client.accounts(), client.categories(), client.tags()]).then(
      ([accountResult, categoryResult, tagResult]) => {
        if (accountResult.ok) setAccounts(accountResult.value);
        else setLoadError(accountResult.message);
        if (categoryResult.ok) setCategories(categoryResult.value);
        else setLoadError(categoryResult.message);
        if (tagResult.ok) setTags(tagResult.value);
        else setLoadError(tagResult.message);
        setLoading(false);
      },
    );
  }, [client]);

  async function saveTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const fromAccountId = String(data.get("fromAccountId") ?? "");
    const toAccountId = String(data.get("toAccountId") ?? "");
    const date = String(data.get("date") ?? "");
    const amount = parseCents(String(data.get("amount") ?? ""));
    setStatus("");
    if (!fromAccountId || !toAccountId || fromAccountId === toAccountId)
      return setError(text.distinctAccounts);
    if (amount === null) return setError(text.badAmount);
    if (!date) return setError(text.badDate);
    setBusy(true);
    setError("");
    const result = await client.transfer({ fromAccountId, toAccountId, amount, date });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    form.reset();
    setStatus(text.created);
  }

  return (
    <Card title={text.add} variant="full">
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <p role="status">{status}</p>
      {loading && <p>{text.loading}</p>}
      {loadError && <p role="alert">{loadError}</p>}
      {!loading && !loadError && (
        <>
          <div className={styles.actions}>
            {modes.map((option) => (
              <button
                key={option.mode}
                type="button"
                className={option.mode === mode ? styles.primary : styles.button}
                aria-pressed={option.mode === mode}
                disabled={busy}
                onClick={() => {
                  setMode(option.mode);
                  setError("");
                  setStatus("");
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
          {mode === "card" ? (
            <QuickPurchase />
          ) : mode === "transfer" ? (
            accounts.length < 2 ? (
              <p>{text.twoAccounts}</p>
            ) : (
              <form
                className={"auth-form " + styles.form}
                onSubmit={(event) => void saveTransfer(event)}
              >
                <label>
                  {text.fromAccount}
                  <select name="fromAccountId" defaultValue={accounts[0]?.id} required>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {text.toAccount}
                  <select name="toAccountId" defaultValue={accounts[1]?.id} required>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {text.amount}
                  <input name="amount" inputMode="decimal" required />
                </label>
                <label>
                  {text.date}
                  <input name="date" type="date" required defaultValue={today} />
                </label>
                {error && (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                )}
                <button className={styles.primary} type="submit" disabled={busy}>
                  {busy ? text.saving : text.save}
                </button>
              </form>
            )
          ) : (
            <EntryForm
              client={client}
              accounts={accounts}
              categories={categories}
              tags={tags}
              today={today}
              onTagCreated={(tag) => setTags((current) => [...current, tag])}
              editing={null}
              onSaved={(_, message) => setStatus(message)}
              onCancel={() => setStatus("")}
            />
          )}
        </>
      )}
      <Link className="auth-link" href="/lancamentos">
        {text.listLink}
      </Link>
    </Card>
  );
}
