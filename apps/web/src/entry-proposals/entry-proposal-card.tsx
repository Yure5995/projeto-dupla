"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CategorySelect } from "../entries/category-split";
import { entriesClient, type AccountOption, type CategoryOption } from "../entries/client";
import { entriesCopy } from "../entries/copy";
import entryStyles from "../entries/entries.module.css";
import { brDate, centsToInput, parseCents } from "../entries/money";
import { confirmProposal, type EntryProposal } from "./client";
import { entryProposalCopy as text } from "./copy";
import styles from "./entry-proposals.module.css";

type Outcome = { kind: "saved"; amount: number; date: string } | { kind: "discarded" };

/**
 * Cartão de confirmação do gasto (M5-08, RF-IA-02, RNF-SEG-28): a IA propôs, a pessoa confere, muda o que
 * precisar e confirma ou descarta. Sem o clique dela, nada é gravado.
 */
export function EntryProposalCard({ proposal }: { proposal: EntryProposal }) {
  const [today] = useState(() => todayInSaoPaulo(new Date()));
  // Uma chave por cartão: clique duplo e nova tentativa não gravam o gasto duas vezes.
  const [key] = useState(() => crypto.randomUUID());
  const [accounts, setAccounts] = useState<AccountOption[] | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [amount, setAmount] = useState(() => centsToInput(proposal.amount));
  const [date, setDate] = useState(proposal.date);
  const [accountId, setAccountId] = useState(proposal.accountId ?? "");
  const [categoryId, setCategoryId] = useState(proposal.categoryId ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    let active = true;
    const client = entriesClient(today);
    void Promise.all([client.accounts(), client.categories()]).then(
      ([accountResult, categoryResult]) => {
        if (!active) return;
        if (!accountResult.ok) return setLoadError(accountResult.message);
        if (!categoryResult.ok) return setLoadError(categoryResult.message);
        setAccounts(accountResult.value);
        setCategories(categoryResult.value);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, today]);

  // Os botões somem quando o cartão fecha: o foco vai para o resultado.
  useEffect(() => {
    if (outcome) result.current?.focus();
  }, [outcome]);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const cents = parseCents(amount);
    if (cents === null) return setError(entriesCopy.badAmount);
    if (!date) return setError(entriesCopy.badDate);
    if (!accountId) return setError(entriesCopy.badAccount);
    setBusy(true);
    setError("");
    const saved = await confirmProposal(
      { amount: cents, date, accountId, ...(categoryId ? { categoryId } : {}) },
      key,
      today,
    );
    setBusy(false);
    if (saved.ok) setOutcome({ kind: "saved", amount: saved.value.amount, date: saved.value.date });
    // A primeira tentativa gravou, a resposta se perdeu e a pessoa mudou o cartão antes de tentar de novo.
    else setError(saved.code === "idempotency_key_reused" ? text.alreadySaved : saved.message);
  }

  if (outcome)
    return (
      <div ref={result} tabIndex={-1} className={`${styles.card} ${styles.result}`}>
        {outcome.kind === "saved" ? (
          <>
            <p>
              {text.saved(formatBRL(moneyCentsSchema.parse(outcome.amount)), brDate(outcome.date))}
            </p>
            <Link className="auth-link" href="/lancamentos">
              {text.viewEntries}
            </Link>
          </>
        ) : (
          <p>{text.discarded}</p>
        )}
      </div>
    );

  return (
    <section className={styles.card} aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{text.title}</h3>
      <p>{text.hint}</p>
      {loadError ? (
        <>
          <p role="alert" className={entryStyles.error}>
            {loadError}
          </p>
          <button
            type="button"
            className={entryStyles.button}
            onClick={() => {
              setLoadError("");
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </button>
        </>
      ) : accounts === null ? (
        <p>{text.loading}</p>
      ) : accounts.length === 0 ? (
        <>
          <p>{text.noAccounts}</p>
          <Link className="auth-link" href="/contas">
            {text.createAccount}
          </Link>
        </>
      ) : (
        <form
          className={`auth-form ${entryStyles.form}`}
          noValidate
          onSubmit={(event) => void confirm(event)}
          onInput={() => setError("")}
          aria-describedby={error ? `${id}-error` : undefined}
        >
          <label>
            {text.amount}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label>
            {text.date}
            <input
              type="date"
              max={today}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label>
            {text.account}
            <select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
              <option value="">{text.chooseAccount}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text.category}
            <CategorySelect
              kind="expense"
              categories={categories}
              value={categoryId}
              onChange={setCategoryId}
            />
          </label>
          {error && (
            <p id={`${id}-error`} className={entryStyles.error} role="alert">
              {error}
            </p>
          )}
          <div className={entryStyles.actions}>
            <button type="submit" className={entryStyles.primary} disabled={busy}>
              {busy ? text.confirming : text.confirm}
            </button>
            <button
              type="button"
              className={entryStyles.button}
              disabled={busy}
              onClick={() => setOutcome({ kind: "discarded" })}
            >
              {text.discard}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
