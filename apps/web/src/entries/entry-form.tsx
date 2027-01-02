"use client";

import { useState, type FormEvent } from "react";
import type {
  AccountOption,
  CategoryOption,
  EntriesClient,
  EntryChanges,
  EntryView,
  NewEntry,
  TagOption,
} from "./client";
import {
  CategorySelect,
  CategorySplit,
  readSplit,
  splitFrom,
  startSplit,
  type SplitLine,
} from "./category-split";
import { entriesCopy as text } from "./copy";
import styles from "./entries.module.css";
import { centsToInput, parseCents } from "./money";
import {
  PurchaseItems,
  purchaseFrom,
  readPurchase,
  startPurchase,
  type Purchase,
} from "./purchase-items";
import { findTag, maxTags, TagField } from "./tag-field";

// Formulário de gasto ou entrada (RF-LAN-01), pago ou a pagar com vencimento (RF-LAN-07).
// Serve para criar e para editar (RF-LAN-02); na edição o tipo não muda, como na API.

type Kind = "expense" | "income";

const linesOf = (entry: EntryView) =>
  entry.categories.map(({ categoryId, amount }) => ({ categoryId, amount }));

/** O que mudou em relação ao lançamento salvo, no formato do PATCH. */
function changesFrom(entry: EntryView, input: NewEntry): EntryChanges {
  const changes: EntryChanges = { version: entry.version };
  if (input.amount !== entry.amount) changes.amount = input.amount;
  if (input.date !== entry.date) changes.date = input.date;
  if (input.accountId !== entry.accountId) changes.accountId = input.accountId;
  const categoryId = input.categoryId ?? null;
  if (input.categories) {
    if (JSON.stringify(input.categories) !== JSON.stringify(linesOf(entry)))
      changes.categories = input.categories;
  } else if (categoryId !== entry.categoryId || entry.categories.length > 1)
    changes.categoryId = categoryId;
  const tagIds = input.tagIds ?? [];
  if (tagIds.length !== entry.tagIds.length || tagIds.some((id) => !entry.tagIds.includes(id)))
    changes.tagIds = tagIds;
  const storeName = input.storeName ?? null;
  if (storeName !== (entry.store?.name ?? null)) changes.storeName = storeName;
  const items = input.items ?? [];
  if (JSON.stringify(items) !== JSON.stringify(entry.items ?? [])) changes.items = items;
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
  tags,
  today,
  editing,
  onTagCreated,
  onSaved,
  onCancel,
}: {
  client: EntriesClient;
  accounts: AccountOption[];
  categories: CategoryOption[];
  tags: TagOption[];
  today: string;
  editing: EntryView | null;
  onTagCreated: (tag: TagOption) => void;
  onSaved: (entry: EntryView, message: string) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<Kind>(editing?.kind === "income" ? "income" : "expense");
  const [paid, setPaid] = useState(editing?.paid ?? true);
  const [amountText, setAmountText] = useState(editing ? centsToInput(editing.amount) : "");
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? "");
  const [split, setSplit] = useState<SplitLine[] | null>(() =>
    splitFrom(editing?.categories ?? []),
  );
  const [tagIds, setTagIds] = useState<string[]>(editing?.tagIds ?? []);
  const [tagName, setTagName] = useState("");
  const [purchase, setPurchase] = useState<Purchase | null>(() => purchaseFrom(editing));
  const [purchaseOpened, setPurchaseOpened] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (accounts.length === 0) return <p>{text.noAccounts}</p>;

  /** Põe a tag escrita no campo, criando se ela ainda não existe. `null` se não deu. */
  async function addTag(): Promise<string[] | null> {
    const existing = findTag(tags, tagName);
    if (existing && tagIds.includes(existing.id)) {
      setTagName("");
      return tagIds;
    }
    if (tagIds.length >= maxTags) {
      setError(text.tooManyTags);
      return null;
    }
    let tag = existing;
    if (!tag) {
      setBusy(true);
      const result = await client.createTag(tagName);
      setBusy(false);
      if (!result.ok) {
        setError(result.message);
        return null;
      }
      tag = result.value;
      onTagCreated(tag);
    }
    const next = [...tagIds, tag.id];
    setTagIds(next);
    setTagName("");
    setError("");
    return next;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const amount = parseCents(amountText);
    if (amount === null) return setError(text.badAmount);
    if (!field("date")) return setError(text.badDate);
    if (!field("accountId")) return setError(text.badAccount);
    const lines = split && readSplit(split, amount);
    if (typeof lines === "string") return setError(lines);
    // Loja e itens são só de gasto; numa entrada, o que estava escrito não vai.
    const bought = kind === "expense" && purchase ? readPurchase(purchase) : { items: [] };
    if (typeof bought === "string") return setError(bought);
    // Tag escrita e não adicionada também vale: a pessoa já disse o que queria.
    const chosenTags = tagName.trim() ? await addTag() : tagIds;
    if (!chosenTags) return;
    const input: NewEntry = {
      kind,
      amount,
      date: field("date"),
      accountId: field("accountId"),
      paid,
      ...(lines ? { categories: lines } : categoryId ? { categoryId } : {}),
      ...(chosenTags.length > 0 ? { tagIds: chosenTags } : {}),
      ...(bought.storeName ? { storeName: bought.storeName } : {}),
      ...(bought.items.length > 0 ? { items: bought.items } : {}),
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
      setAmountText("");
      setCategoryId("");
      setSplit(null);
      setTagIds([]);
      setPurchase(null);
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
              onChange={() => {
                // As categorias de gasto e de entrada são outras.
                setKind(option);
                setCategoryId("");
                setSplit(null);
              }}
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
          value={amountText}
          onChange={(event) => setAmountText(event.target.value)}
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
      {split ? (
        <CategorySplit
          kind={kind}
          categories={categories}
          total={parseCents(amountText)}
          lines={split}
          onChange={setSplit}
          onSingle={() => {
            setCategoryId(split[0]?.categoryId ?? "");
            setSplit(null);
          }}
        />
      ) : (
        <>
          <label>
            {text.category}
            <CategorySelect
              kind={kind}
              categories={categories}
              value={categoryId}
              onChange={setCategoryId}
            />
          </label>
          <button
            type="button"
            className={styles.button}
            onClick={() => setSplit(startSplit(categoryId))}
          >
            {text.split}
          </button>
        </>
      )}
      <label>
        {text.description}
        <input
          name="description"
          maxLength={140}
          placeholder={text.descriptionPlaceholder}
          defaultValue={editing?.description ?? ""}
        />
      </label>
      <TagField
        tags={tags}
        selected={tagIds}
        name={tagName}
        disabled={busy}
        onName={setTagName}
        onAdd={() => void addTag()}
        onRemove={(id) => setTagIds(tagIds.filter((other) => other !== id))}
      />
      {kind === "expense" &&
        (purchase ? (
          <PurchaseItems
            purchase={purchase}
            total={parseCents(amountText)}
            isNew={purchaseOpened}
            onChange={setPurchase}
            onRemove={() => setPurchase(null)}
          />
        ) : (
          <button
            type="button"
            className={styles.button}
            onClick={() => {
              setPurchase(startPurchase());
              setPurchaseOpened(true);
            }}
          >
            {text.purchaseOpen}
          </button>
        ))}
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
