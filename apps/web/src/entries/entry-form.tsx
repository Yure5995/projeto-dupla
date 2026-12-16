"use client";

import { useState, type FormEvent } from "react";
import type {
  AccountOption,
  CategoryOption,
  EntriesClient,
  EntryChanges,
  EntryView,
  NewEntry,
} from "./client";
import { entriesCopy as text } from "./copy";
import styles from "./entries.module.css";
import { centsToInput, parseCents } from "./money";

// Formulário de gasto ou entrada (RF-LAN-01), pago ou a pagar com vencimento (RF-LAN-07).
// Serve para criar e para editar (RF-LAN-02); na edição o tipo não muda, como na API.

type Kind = "expense" | "income";

function CategorySelect({
  kind,
  categories,
  value,
}: {
  kind: Kind;
  categories: CategoryOption[];
  value: string;
}) {
  const visible = categories.filter((c) => c.kind === kind && (!c.hidden || c.id === value));
  return (
    <select name="categoryId" defaultValue={value}>
      <option value="">{text.noCategory}</option>
      {visible.map((category) => (
        <optgroup key={category.id} label={category.name}>
          <option value={category.id}>{category.name}</option>
          {category.children
            .filter((child) => !child.hidden || child.id === value)
            .map((child) => (
              <option key={child.id} value={child.id}>
                {child.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

/** O que mudou em relação ao lançamento salvo, no formato do PATCH. */
function changesFrom(entry: EntryView, input: NewEntry): EntryChanges {
  const changes: EntryChanges = { version: entry.version };
  if (input.amount !== entry.amount) changes.amount = input.amount;
  if (input.date !== entry.date) changes.date = input.date;
  if (input.accountId !== entry.accountId) changes.accountId = input.accountId;
  const categoryId = input.categoryId ?? null;
  if (categoryId !== entry.categoryId) changes.categoryId = categoryId;
  const description = input.description ?? null;
  if (description !== entry.description) changes.description = description;
  if (input.paid !== entry.paid) changes.paid = input.paid;
  const dueOn = input.dueOn ?? null;
  if (dueOn !== entry.dueOn) changes.dueOn = dueOn;
  return changes;
}

export function EntryForm({
  client,
  accounts,
  categories,
  today,
  editing,
  onSaved,
  onCancel,
}: {
  client: EntriesClient;
  accounts: AccountOption[];
  categories: CategoryOption[];
  today: string;
  editing: EntryView | null;
  onSaved: (entry: EntryView, message: string) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<Kind>(editing?.kind === "income" ? "income" : "expense");
  const [paid, setPaid] = useState(editing?.paid ?? true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (accounts.length === 0) return <p>{text.noAccounts}</p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const amount = parseCents(field("amount"));
    if (amount === null) return setError(text.badAmount);
    if (!field("date")) return setError(text.badDate);
    if (!field("accountId")) return setError(text.badAccount);
    const input: NewEntry = {
      kind,
      amount,
      date: field("date"),
      accountId: field("accountId"),
      paid,
      ...(field("categoryId") ? { categoryId: field("categoryId") } : {}),
      ...(field("description") ? { description: field("description") } : {}),
      ...(!paid && field("dueOn") ? { dueOn: field("dueOn") } : {}),
    };

    setBusy(true);
    const result = editing
      ? await client.update(editing.id, changesFrom(editing, input))
      : await client.create(input);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    if (!editing) {
      form.reset();
      setPaid(true);
    }
    onSaved(result.value, editing ? text.updated : text.created);
  }

  return (
    <form
      className={`auth-form ${styles.form}`}
      method="post"
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      aria-describedby={error ? "entry-error" : undefined}
    >
      <fieldset className={styles.kinds} disabled={editing !== null}>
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
      <label>
        {text.amount}
        <input
          name="amount"
          required
          inputMode="decimal"
          autoComplete="off"
          placeholder={text.amountPlaceholder}
          defaultValue={editing ? centsToInput(editing.amount) : ""}
        />
      </label>
      <label>
        {text.date}
        <input name="date" type="date" required defaultValue={editing?.date ?? today} />
      </label>
      <label>
        {text.account}
        <select name="accountId" required defaultValue={editing?.accountId ?? accounts[0]?.id}>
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
          key={kind}
          kind={kind}
          categories={categories}
          value={editing?.kind === kind ? (editing.categoryId ?? "") : ""}
        />
      </label>
      <label>
        {text.description}
        <input
          name="description"
          maxLength={140}
          placeholder={text.descriptionPlaceholder}
          defaultValue={editing?.description ?? ""}
        />
      </label>
      <label className="auth-check">
        <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
        {kind === "income" ? text.paidIncome : text.paidExpense}
      </label>
      {!paid && (
        <label>
          {text.dueOn}
          <input name="dueOn" type="date" defaultValue={editing?.dueOn ?? ""} />
        </label>
      )}
      {editing?.recurrenceId && <small className="muted">{text.recurringHint}</small>}
      {error && (
        <p id="entry-error" className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.save}
        </button>
        {editing && (
          <button type="button" className={styles.button} onClick={onCancel}>
            {text.cancel}
          </button>
        )}
      </div>
    </form>
  );
}
