"use client";

import { formatBRL } from "@rumo/motor";
import {
  MAX_DIAGNOSIS_DESCRIPTION,
  MAX_REMAINING_INSTALLMENTS,
  moneyCentsSchema,
} from "@rumo/tipos";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { debtCopy } from "../debts/copy";
import type { AccountOption, CategoryOption } from "../entries/client";
import { parseCents, parseReais } from "../entries/money";
import {
  emptyAnswers,
  limits,
  loadAnswers,
  parseRate,
  storeAnswers,
  type Answers,
  type DebtItem,
  type DebtKind,
  type MonthlyItem,
} from "./answers";
import type { DiagnosisClient } from "./client";
import { diagnosisCopy as text } from "./copy";
import styles from "./diagnosis.module.css";
import type { Draft } from "./draft";
import { ItemForm, type Read } from "./item-form";

// Etapas 3 a 6 do diagnóstico (M2-25): renda, gastos fixos, dívidas e revisão. Só com a pessoa na conta, e
// tudo vai para a API de uma vez, no fim.

interface Loaded {
  owner: string;
  accounts: AccountOption[];
  categories: CategoryOption[];
  existing: boolean;
}
type State =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "signedOut" }
  | ({ phase: "ready" } & Loaded);

const money = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));
/** A API aceita até 30 dias; quem demorou mais fica no limite. */
const maxSeconds = 30 * 24 * 60 * 60;

async function load(client: DiagnosisClient): Promise<State> {
  const owner = await client.owner();
  if (!owner.ok) return { phase: "error", message: owner.message };
  if (owner.value === null) return { phase: "signedOut" };
  const [accounts, categories, recurrences, debts] = await Promise.all([
    client.accounts(),
    client.categories(),
    client.recurrences(),
    client.debts(),
  ]);
  if (!accounts.ok) return { phase: "error", message: accounts.message };
  if (!categories.ok) return { phase: "error", message: categories.message };
  if (!recurrences.ok) return { phase: "error", message: recurrences.message };
  if (!debts.ok) return { phase: "error", message: debts.message };
  return {
    phase: "ready",
    owner: owner.value,
    accounts: accounts.value,
    categories: categories.value,
    existing: recurrences.value.length > 0 || debts.value.debts.length > 0,
  };
}

const readMonthly: Read<MonthlyItem> = (field) => {
  const amount = parseCents(field("amount"));
  if (amount === null) return { error: text.badAmount };
  const dayOfMonth = Number(field("day"));
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 31)
    return { error: text.badDay };
  return {
    item: {
      amount,
      dayOfMonth,
      ...(field("categoryId") ? { categoryId: field("categoryId") } : {}),
      ...(field("description") ? { description: field("description") } : {}),
    },
  };
};

const readDebt: Read<DebtItem> = (field) => {
  const monthlyPayment = parseCents(field("payment"));
  if (monthlyPayment === null) return { error: text.badAmount };
  const remainingInstallments = Number(field("installments"));
  if (
    !Number.isInteger(remainingInstallments) ||
    remainingInstallments < 1 ||
    remainingInstallments > MAX_REMAINING_INSTALLMENTS
  )
    return { error: text.badInstallments };
  const remainingPrincipal = field("principal") ? parseCents(field("principal")) : null;
  if (field("principal") && remainingPrincipal === null) return { error: text.badPrincipal };
  const monthlyRate = field("rate") ? parseRate(field("rate")) : null;
  if (field("rate") && monthlyRate === null) return { error: text.badRate };
  return {
    item: {
      kind: field("kind") as DebtKind,
      ...(field("description") ? { description: field("description") } : {}),
      monthlyPayment,
      remainingInstallments,
      remainingPrincipal,
      monthlyRate,
    },
  };
};

function DescriptionField() {
  return (
    <label className={styles.field}>
      {text.description}
      <input name="description" maxLength={MAX_DIAGNOSIS_DESCRIPTION} autoComplete="off" />
    </label>
  );
}

function MonthlyFields({
  kind,
  categories,
}: {
  kind: "income" | "expense";
  categories: CategoryOption[];
}) {
  return (
    <>
      <label className={styles.field}>
        {text.amount}
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder={text.amountPlaceholder}
        />
      </label>
      <label className={styles.field}>
        {text.day}
        <input name="day" inputMode="numeric" autoComplete="off" maxLength={2} />
      </label>
      <label className={styles.field}>
        {text.category}
        <select name="categoryId" defaultValue="">
          <option value="">{text.noCategory}</option>
          {categories
            .filter((category) => category.kind === kind && !category.hidden)
            .map((category) => (
              <optgroup key={category.id} label={category.name}>
                <option value={category.id}>{category.name}</option>
                {category.children
                  .filter((child) => !child.hidden)
                  .map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.name}
                    </option>
                  ))}
              </optgroup>
            ))}
        </select>
      </label>
      <DescriptionField />
    </>
  );
}

export function MoneySteps({
  client,
  draft,
  onDraft,
  onStorageError,
  onSent,
}: {
  client: DiagnosisClient;
  draft: Draft;
  onDraft: (draft: Draft) => void;
  onStorageError: () => void;
  onSent: (draft: Draft, notice: string) => void;
}) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Trava na hora: dois cliques seguidos chegam antes de o botão desligar na tela.
  const working = useRef(false);

  useEffect(() => {
    let active = true;
    void load(client).then((result) => {
      if (!active) return;
      if (result.phase === "ready") setAnswers(loadAnswers(result.owner));
      setState(result);
    });
    return () => {
      active = false;
    };
  }, [client, attempt]);

  // Sem as respostas (venceram, ou é outra pessoa), a etapa guardada não vale: volta para a renda.
  const lost = state.phase === "ready" && answers === null;
  useEffect(() => {
    if (lost && (draft.step !== 3 || draft.completedAt !== null))
      onDraft({ ...draft, step: 3, completedAt: null });
  }, [lost, draft, onDraft]);

  if (state.phase === "loading") return <p aria-live="polite">{text.loading}</p>;
  if (state.phase === "error")
    return (
      <>
        <p role="alert">{state.message}</p>
        <div className="guided-buttons">
          <button
            type="button"
            onClick={() => {
              setState({ phase: "loading" });
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </button>
        </div>
      </>
    );
  if (state.phase === "signedOut")
    return (
      <>
        <p>
          <strong>{text.signIn}</strong>
        </p>
        <p>{text.signInWhy}</p>
        <div className="guided-buttons">
          <button type="button" onClick={() => onDraft({ ...draft, step: 2 })}>
            {text.back}
          </button>
        </div>
        <Link className="auth-link" href="/entrar">
          {text.signInLink}
        </Link>
      </>
    );

  const { owner, accounts, categories } = state;
  const current = answers ?? emptyAnswers(owner);
  const categoryNames = new Map(
    categories.flatMap((c) => [c, ...c.children]).map((c) => [c.id, c.name]),
  );
  const monthlyName = (fallback: string) => (item: MonthlyItem) =>
    item.description ?? categoryNames.get(item.categoryId ?? "") ?? fallback;
  const debtName = (debt: DebtItem) => debt.description ?? debtCopy.kinds[debt.kind];
  const monthlyDetail = (item: MonthlyItem) =>
    [text.everyDay(item.dayOfMonth), categoryNames.get(item.categoryId ?? "")]
      .filter(Boolean)
      .join(" · ");

  function update(changes: Partial<Answers>): Answers {
    // Depois do primeiro envio o prazo não renova: ele não pode passar do da chave na API.
    const savedAt = draft.completedAt === null ? Date.now() : current.savedAt;
    const next = { ...current, ...changes, savedAt };
    setAnswers(next);
    if (!storeAnswers(next)) onStorageError();
    return next;
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working.current) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get("accountName") ?? "").trim();
    const typed = String(data.get("accountBalance") ?? "").trim();
    if (!name) return setError(text.badAccountName);
    const balance = typed ? parseReais(typed) : 0;
    if (balance === null) return setError(text.badBalance);
    working.current = true;
    setBusy(true);
    setError("");
    const result = await client.createAccount(name, balance);
    working.current = false;
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setState({ phase: "ready", ...(state as Loaded), accounts: [...accounts, result.value] });
    update({ accountId: result.value.id });
  }

  const needsAccount = current.incomes.length > 0 || current.fixedExpenses.length > 0;
  const account = accounts.find((a) => a.id === current.accountId) ?? accounts[0];

  async function finish() {
    if (working.current || !draft.goal) return;
    if (needsAccount && !account) return setError(text.accountMissing);
    working.current = true;
    setBusy(true);
    setError("");
    const sending = { ...draft, completedAt: draft.completedAt ?? Date.now() };
    // Guarda antes de enviar: se a resposta se perder, a nova tentativa repete o mesmo pedido.
    const saved = update(account ? { accountId: account.id } : {});
    onDraft(sending);
    const seconds = Math.floor((sending.completedAt - sending.startedAt) / 1000);
    const result = await client.complete(
      {
        goal: draft.goal,
        durationSeconds: Math.min(maxSeconds, Math.max(0, seconds)),
        ...(needsAccount && account ? { accountId: account.id } : {}),
        incomes: saved.incomes,
        fixedExpenses: saved.fixedExpenses,
        debts: saved.debts,
      },
      saved.key,
    );
    working.current = false;
    setBusy(false);
    if (!result.ok) return setError(result.message);
    storeAnswers(null);
    onSent({ ...sending, step: 7, sent: true }, result.value.alreadySaved ? text.alreadySaved : "");
  }

  if (draft.step === 3 || draft.step === 4) {
    const income = draft.step === 3;
    const field = income ? "incomes" : "fixedExpenses";
    return (
      <>
        {income && state.existing && <p>{text.existing}</p>}
        <ItemForm
          key={field}
          hint={income ? text.incomesHint : text.expensesHint}
          items={current[field]}
          max={limits[field]}
          name={monthlyName(income ? text.income : text.expense)}
          detail={monthlyDetail}
          value={(item) => money(item.amount)}
          read={readMonthly}
          onChange={(items) => update({ [field]: items })}
          onNext={(items) => {
            update({ [field]: items });
            onDraft({ ...draft, step: income ? 4 : 5 });
          }}
          onBack={() => onDraft({ ...draft, step: income ? 2 : 3 })}
        >
          <MonthlyFields kind={income ? "income" : "expense"} categories={categories} />
        </ItemForm>
      </>
    );
  }
  if (draft.step === 5)
    return (
      <ItemForm
        key="debts"
        hint={text.debtsHint}
        items={current.debts}
        max={limits.debts}
        name={debtName}
        detail={(debt) => text.debtLine(debt.remainingInstallments)}
        value={(debt) => money(debt.monthlyPayment)}
        read={readDebt}
        onChange={(debts) => update({ debts })}
        onNext={(debts) => {
          update({ debts });
          onDraft({ ...draft, step: 6 });
        }}
        onBack={() => onDraft({ ...draft, step: 4 })}
      >
        <label className={styles.field}>
          {text.debtKind}
          <select name="kind" defaultValue="personal_loan">
            {Object.entries(debtCopy.kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {text.payment}
          <input
            name="payment"
            inputMode="decimal"
            autoComplete="off"
            placeholder={text.amountPlaceholder}
          />
        </label>
        <label className={styles.field}>
          {text.installments}
          <input name="installments" inputMode="numeric" autoComplete="off" maxLength={3} />
        </label>
        <label className={styles.field}>
          {text.principal}
          <input name="principal" inputMode="decimal" autoComplete="off" />
        </label>
        <label className={styles.field}>
          {text.rate}
          <input name="rate" inputMode="decimal" autoComplete="off" />
        </label>
        <DescriptionField />
      </ItemForm>
    );

  const groups = [
    {
      title: text.incomes,
      lines: current.incomes.map((i) => [monthlyName(text.income)(i), money(i.amount)]),
    },
    {
      title: text.expenses,
      lines: current.fixedExpenses.map((i) => [monthlyName(text.expense)(i), money(i.amount)]),
    },
    {
      title: text.debts,
      lines: current.debts.map((d) => [debtName(d), money(d.monthlyPayment)]),
    },
  ];
  return (
    <>
      {groups.map(({ title, lines }) => (
        <section key={title} className={styles.section}>
          <h3>{title}</h3>
          {lines.length === 0 ? (
            <p className="muted">{text.none}</p>
          ) : (
            <ul className="rows">
              {lines.map(([name, value], index) => (
                <li key={index}>
                  <span className={styles.name}>{name}</span>
                  <strong>{value}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {needsAccount &&
        (account ? (
          <div className={styles.fields}>
            <label className={styles.field}>
              {text.account}
              <select
                value={account.id}
                disabled={busy}
                onChange={(event) => update({ accountId: event.target.value })}
              >
                {accounts.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <form
            className={styles.fields}
            method="post"
            noValidate
            onSubmit={(event) => void createAccount(event)}
          >
            <p>
              <strong>{text.newAccount}</strong>
            </p>
            <label className={styles.field}>
              {text.accountName}
              <input
                name="accountName"
                maxLength={80}
                autoComplete="off"
                placeholder={text.accountNamePlaceholder}
              />
            </label>
            <label className={styles.field}>
              {text.accountBalance}
              <input
                name="accountBalance"
                inputMode="decimal"
                autoComplete="off"
                placeholder={text.amountPlaceholder}
              />
            </label>
            <button type="submit" className={styles.button} disabled={busy}>
              {text.createAccount}
            </button>
          </form>
        ))}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <form
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          void finish();
        }}
      >
        <div className="guided-buttons">
          <button type="button" disabled={busy} onClick={() => onDraft({ ...draft, step: 5 })}>
            {text.back}
          </button>
          <button type="submit" disabled={busy}>
            {busy ? text.sending : text.finish}
          </button>
        </div>
      </form>
    </>
  );
}
