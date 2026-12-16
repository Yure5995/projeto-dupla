"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Card } from "../components";
import { entriesClient, type AccountOption, type CategoryOption } from "./client";
import { entriesCopy as text } from "./copy";
import { EntryForm } from "./entry-form";
import styles from "./entries.module.css";
import { parseCents } from "./money";

export function QuickEntry() {
  const [today] = useState(() => todayInSaoPaulo(new Date()));
  const [client] = useState(() => entriesClient(today));
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [transfer, setTransfer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    void Promise.all([client.accounts(), client.categories()]).then(
      ([accountResult, categoryResult]) => {
        if (accountResult.ok) setAccounts(accountResult.value);
        else setLoadError(accountResult.message);
        if (categoryResult.ok) setCategories(categoryResult.value);
        else setLoadError(categoryResult.message);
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
      return setError("Escolha duas contas diferentes.");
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
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => {
              setTransfer(!transfer);
              setError("");
              setStatus("");
            }}
          >
            {transfer ? "Gasto ou entrada" : text.kinds.transfer}
          </button>
          {transfer ? (
            accounts.length < 2 ? (
              <p>Cadastre duas contas para fazer uma transferência.</p>
            ) : (
              <form
                className={"auth-form " + styles.form}
                onSubmit={(event) => void saveTransfer(event)}
              >
                <label>
                  Conta de origem
                  <select name="fromAccountId" defaultValue={accounts[0]?.id} required>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Conta de destino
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
              today={today}
              editing={null}
              onSaved={(_, message) => setStatus(message)}
              onCancel={() => setStatus("")}
            />
          )}
        </>
      )}
      <Link className="auth-link" href="/lancamentos">
        Ver lançamentos
      </Link>
    </Card>
  );
}
