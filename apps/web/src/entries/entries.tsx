"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import { entriesClient, type CategoryOption, type EntryView, type AccountOption } from "./client";
import { entriesCopy as text } from "./copy";
import { EntryForm } from "./entry-form";
import styles from "./entries.module.css";
import { addMonths, brDate, monthBounds, monthLabel } from "./money";

// Tela de lançamentos (M2-05, RF-LAN-01, 02, 07): os lançamentos do mês, do mais novo para o mais
// antigo, com formulário para registrar, editar, marcar como pago e apagar (vai para a lixeira).

function flatten(categories: CategoryOption[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const category of categories) {
    names.set(category.id, category.name);
    for (const child of category.children) names.set(child.id, child.name);
  }
  return names;
}

/** Entrada soma, gasto subtrai. Transferência, ajuste e saldo inicial aparecem sem sinal. */
function signed(entry: EntryView): number {
  return entry.kind === "expense" ? -entry.amount : entry.amount;
}

export function Entries() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => entriesClient(today), [today]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [entries, setEntries] = useState<EntryView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [editing, setEditing] = useState<EntryView | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [undoId, setUndoId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accountNames = useMemo(() => new Map(accounts.map((a) => [a.id, a.name])), [accounts]);
  const categoryNames = useMemo(() => flatten(categories), [categories]);

  useEffect(() => {
    void Promise.all([client.accounts(), client.categories()]).then(([acc, cat]) => {
      if (acc.ok) setAccounts(acc.value);
      else setError(acc.message);
      if (cat.ok) setCategories(cat.value);
      else setError(cat.message);
    });
  }, [client]);

  const load = useCallback(
    async (more?: string) => {
      const { from, to } = monthBounds(month);
      setLoading(true);
      const result = await client.list(from, to, more);
      setLoading(false);
      if (!result.ok) return setError(result.message);
      setEntries((current) => (more ? [...current, ...result.value.items] : result.value.items));
      setCursor(result.value.nextCursor);
    },
    [client, month],
  );

  useEffect(() => {
    void load();
  }, [load]);

  function saved(entry: EntryView, message: string) {
    setEditing(null);
    setUndoId(null);
    setStatus(message);
    if (entry.date.slice(0, 7) !== month) setMonth(entry.date.slice(0, 7));
    else void load();
  }

  async function markPaid(entry: EntryView) {
    setBusy(true);
    const result = await client.update(entry.id, { version: entry.version, paid: true });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setEntries((current) => current.map((e) => (e.id === entry.id ? result.value : e)));
    setUndoId(null);
    setStatus(entry.kind === "income" ? text.receivedDone : text.paidDone);
  }

  async function remove(entry: EntryView) {
    setBusy(true);
    const result = await client.remove(entry.id);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    if (editing?.id === entry.id) setEditing(null);
    setEntries((current) => current.filter((e) => e.id !== entry.id));
    setUndoId(entry.id);
    setStatus(text.removed);
  }

  async function undo() {
    if (!undoId) return;
    setBusy(true);
    const result = await client.restore(undoId);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setUndoId(null);
    setStatus(text.restored);
    void load();
  }

  function describe(entry: EntryView): string {
    return (
      entry.description ??
      (entry.categoryId ? categoryNames.get(entry.categoryId) : undefined) ??
      text.kinds[entry.kind]
    );
  }

  async function exportMonth() {
    setError("");
    setStatus(text.exporting);
    setBusy(true);
    const { from, to } = monthBounds(month);
    const result = await client.exportCsv(from, to);
    setBusy(false);
    if (!result.ok) {
      setStatus("");
      return setError(result.message);
    }
    const url = URL.createObjectURL(result.value.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.value.fileName;
    link.click();
    URL.revokeObjectURL(url);
    setUndoId(null);
    setStatus(text.exported);
  }

  const editable = (entry: EntryView) => entry.kind === "expense" || entry.kind === "income";

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
        {undoId && (
          <button type="button" className={styles.link} disabled={busy} onClick={() => void undo()}>
            {text.undo}
          </button>
        )}
      </p>
      <div className={`grid ${styles.grid}`}>
        <Card title={text.list} variant="full">
          <nav className={styles.months} aria-label={text.monthLabel(monthLabel(month))}>
            <button
              type="button"
              className={styles.button}
              onClick={() => setMonth(addMonths(month, -1))}
            >
              <span aria-hidden="true">←</span> {text.previousMonth}
            </button>
            <strong aria-live="polite">{monthLabel(month)}</strong>
            <button
              type="button"
              className={styles.button}
              onClick={() => setMonth(addMonths(month, 1))}
            >
              {text.nextMonth} <span aria-hidden="true">→</span>
            </button>
          </nav>
          <p className={styles.export}>
            <button
              type="button"
              className={styles.button}
              disabled={busy}
              onClick={() => void exportMonth()}
            >
              {text.exportMonth}
            </button>
          </p>
          {loading && entries.length === 0 ? (
            <p className="muted">{text.loading}</p>
          ) : entries.length === 0 ? (
            <p>{text.empty}</p>
          ) : (
            <ul className={styles.list}>
              {entries.map((entry) => (
                <li key={entry.id}>
                  <div className={styles.info}>
                    <strong>{describe(entry)}</strong>
                    <small>
                      {brDate(entry.date)} · {accountNames.get(entry.accountId) ?? text.account}
                      {editable(entry) &&
                        ` · ${entry.categoryId ? (categoryNames.get(entry.categoryId) ?? text.noCategory) : text.noCategory}`}
                    </small>
                    {!entry.paid && (
                      <small className={styles.pending}>
                        {entry.kind === "income"
                          ? text.toReceive(entry.dueOn && brDate(entry.dueOn))
                          : text.toPay(entry.dueOn && brDate(entry.dueOn))}
                      </small>
                    )}
                    {entry.recurrenceId && <small className="muted">{text.recurring}</small>}
                  </div>
                  <div className={styles.side}>
                    <Money
                      cents={signed(entry)}
                      className={entry.kind === "income" ? "positive" : ""}
                    />
                    {editable(entry) && (
                      <div className={styles.rowActions}>
                        {!entry.paid && (
                          <button
                            type="button"
                            className={styles.button}
                            disabled={busy}
                            onClick={() => void markPaid(entry)}
                          >
                            {entry.kind === "income" ? text.markReceived : text.markPaid}
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.button}
                          disabled={busy}
                          aria-label={`${text.edit}: ${describe(entry)}`}
                          onClick={() => {
                            setStatus("");
                            setEditing(entry);
                          }}
                        >
                          {text.edit}
                        </button>
                        <button
                          type="button"
                          className={styles.button}
                          disabled={busy}
                          aria-label={`${text.remove}: ${describe(entry)}`}
                          onClick={() => void remove(entry)}
                        >
                          {text.remove}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {cursor && (
            <button
              type="button"
              className={styles.button}
              disabled={loading}
              onClick={() => void load(cursor)}
            >
              {text.more}
            </button>
          )}
        </Card>
        <Card title={editing ? text.editing : text.add} variant="full">
          <EntryForm
            key={editing ? `${editing.id}-${editing.version}` : "new"}
            client={client}
            accounts={accounts}
            categories={categories}
            today={today}
            editing={editing}
            onSaved={saved}
            onCancel={() => setEditing(null)}
          />
        </Card>
      </div>
    </>
  );
}
