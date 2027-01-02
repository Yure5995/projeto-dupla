"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Card, Money } from "../components";
import {
  entriesClient,
  signedCents,
  type AccountOption,
  type CategoryOption,
  type EntrySearch,
  type EntryView,
  type TagOption,
} from "./client";
import { entriesCopy as text } from "./copy";
import { EntryDialog } from "./entry-dialog";
import { EntryForm } from "./entry-form";
import styles from "./entries.module.css";
import {
  addMonths,
  brDate,
  dayLabel,
  monthBounds,
  monthLabel,
  parseSearch,
  previousDay,
} from "./money";
import { PurchaseDetail } from "./purchase-items";

// Tela de lançamentos (M2-05, RF-LAN-01, 02, 07): os lançamentos do mês, do mais novo para o mais
// antigo e juntos por dia. Tocar na linha abre as ações: editar, marcar como pago e apagar (lixeira).
// Registrar é no lançamento rápido, o + (#353).
// A busca (M3-26, RF-BUS-01) troca o mês por todos os meses, pelo texto ou pelo valor digitado.

function flatten(categories: CategoryOption[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const category of categories) {
    names.set(category.id, category.name);
    for (const child of category.children) names.set(child.id, child.name);
  }
  return names;
}

export function Entries() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => entriesClient(today), [today]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [entries, setEntries] = useState<EntryView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [cards, setCards] = useState<AccountOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [tags, setTags] = useState<TagOption[]>([]);
  const [tagFilter, setTagFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  /** Busca ativa: o termo como a pessoa digitou e o filtro que vai para a API. */
  const [search, setSearch] = useState<{ term: string; filter: EntrySearch } | null>(null);
  const lastLoad = useRef(0);
  /** O que a pessoa pediu para ver. A lista e o erro só aparecem na visão de que são. */
  const view = JSON.stringify([month, tagFilter, search]);
  const [shownView, setShownView] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ view: string; message: string } | null>(null);
  const [optionsError, setOptionsError] = useState("");
  /** O lançamento aberto na janela: primeiro as ações, depois o formulário. */
  const [opened, setOpened] = useState<{ entry: EntryView; editing: boolean } | null>(null);
  const close = () => setOpened(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [undoId, setUndoId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accountNames = useMemo(
    () => new Map([...accounts, ...cards].map((a) => [a.id, a.name])),
    [accounts, cards],
  );
  const cardIds = useMemo(() => new Set(cards.map((card) => card.id)), [cards]);
  const categoryNames = useMemo(() => flatten(categories), [categories]);

  useEffect(() => {
    void Promise.all([client.accounts(), client.categories(), client.tags(), client.cards()]).then(
      ([acc, cat, tag, card]) => {
        if (acc.ok) setAccounts(acc.value);
        else setOptionsError(acc.message);
        if (cat.ok) setCategories(cat.value);
        else setOptionsError(cat.message);
        if (tag.ok) setTags(tag.value);
        else setOptionsError(tag.message);
        if (card.ok) setCards(card.value);
        else setOptionsError(card.message);
      },
    );
  }, [client]);

  const load = useCallback(
    async (more?: string) => {
      const { from, to } = monthBounds(month);
      setLoading(true);
      const thisLoad = ++lastLoad.current;
      const tag = tagFilter || undefined;
      const result = search
        ? await client.search(search.filter, more, tag)
        : await client.list(from, to, more, tag);
      // Trocou o mês, a tag ou a busca antes da resposta: só vale a última.
      if (thisLoad !== lastLoad.current) return;
      setLoading(false);
      if (!result.ok) return setLoadError({ view, message: result.message });
      setLoadError(null);
      setShownView(view);
      setEntries((current) => (more ? [...current, ...result.value.items] : result.value.items));
      setCursor(result.value.nextCursor);
    },
    [client, month, tagFilter, search, view],
  );

  useEffect(() => {
    void load();
  }, [load]);

  function saved(entry: EntryView, message: string) {
    close();
    setUndoId(null);
    setStatus(message);
    // Sem a tag do filtro, o lançamento salvo ficaria escondido.
    const hidden = tagFilter !== "" && !entry.tagIds.includes(tagFilter);
    if (hidden) setTagFilter("");
    if (search) void load();
    else if (entry.date.slice(0, 7) !== month) setMonth(entry.date.slice(0, 7));
    else if (!hidden) void load();
  }

  function runSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filter = parseSearch(searchInput);
    setStatus("");
    setUndoId(null);
    setSearch(filter ? { term: searchInput.trim(), filter } : null);
  }

  function clearSearch() {
    setSearchInput("");
    setSearch(null);
  }

  async function markPaid(entry: EntryView) {
    setError("");
    setBusy(true);
    const result = await client.update(entry.id, { version: entry.version, paid: true });
    setBusy(false);
    close();
    if (!result.ok) return setError(result.message);
    setEntries((current) => current.map((e) => (e.id === entry.id ? result.value : e)));
    setUndoId(null);
    setStatus(entry.kind === "income" ? text.receivedDone : text.paidDone);
  }

  async function remove(entry: EntryView) {
    setError("");
    setBusy(true);
    const result = await client.remove(entry.id);
    setBusy(false);
    close();
    if (!result.ok) return setError(result.message);
    setEntries((current) => current.filter((e) => e.id !== entry.id));
    setUndoId(entry.id);
    setStatus(text.removed);
  }

  async function undo() {
    if (!undoId) return;
    setError("");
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

  function categoryText(entry: EntryView): string {
    const name = (id: string | null) => (id && categoryNames.get(id)) || text.noCategory;
    if (entry.categories.length < 2) return name(entry.categoryId);
    return entry.categories
      .map((line) => `${name(line.categoryId)} ${formatBRL(moneyCentsSchema.parse(line.amount))}`)
      .join(" + ");
  }

  /** " · parcela 2 de 10" na compra parcelada; vazio nas outras. */
  const installmentText = ({ installmentNumber, installmentCount }: EntryView) =>
    installmentNumber && installmentCount
      ? ` · ${text.installment(installmentNumber, installmentCount)}`
      : "";

  const tagNames = (entry: EntryView) =>
    tags.filter((tag) => entry.tagIds.includes(tag.id)).map((tag) => tag.name);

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

  const rowId = (entry: EntryView) => `lancamento-${entry.id}`;

  const dueText = (entry: EntryView, dueOn = entry.dueOn) =>
    (entry.kind === "income" ? text.toReceive : text.toPay)(dueOn && brDate(dueOn));

  const yesterday = previousDay(today);
  const dayTitle = (date: string) =>
    date === today ? text.today : date === yesterday ? text.yesterday : dayLabel(date, today);

  // A lista já vem do mais novo para o mais antigo: o dia muda quando a data muda.
  const days: { date: string; items: EntryView[] }[] = [];
  for (const entry of entries) {
    const last = days.at(-1);
    if (last?.date === entry.date) last.items.push(entry);
    else days.push({ date: entry.date, items: [entry] });
  }

  /** Detalhe e ações de um lançamento, na janela que abre ao tocar na linha (#353). */
  function detail(entry: EntryView) {
    return (
      <>
        <p>
          <Money cents={signedCents(entry)} className={entry.kind === "income" ? "positive" : ""} />{" "}
          · {brDate(entry.date)} · {accountNames.get(entry.accountId) ?? text.account}
          {installmentText(entry)}
          {editable(entry) && ` · ${categoryText(entry)}`}
        </p>
        {!entry.paid && <p className={styles.pending}>{dueText(entry)}</p>}
        <PurchaseDetail entry={entry} />
        {entry.recurrenceId && <p className="muted">{text.recurring}</p>}
        {!editable(entry) && <p className="muted">{text.readOnly}</p>}
        <div className={styles.menu}>
          {editable(entry) && (
            <>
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
              {cardIds.has(entry.accountId) ? (
                // A API não muda compra no cartão por aqui (`cardPurchaseNotEditable`).
                <Link className={styles.button} href={`/cartoes?cartao=${entry.accountId}`}>
                  {text.seeInvoice}
                </Link>
              ) : (
                <button
                  type="button"
                  className={styles.button}
                  disabled={busy}
                  onClick={() => setOpened({ entry, editing: true })}
                >
                  {text.edit}
                </button>
              )}
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                onClick={() => void remove(entry)}
              >
                {text.remove}
              </button>
            </>
          )}
          <button type="button" className={styles.button} onClick={close}>
            {text.close}
          </button>
        </div>
      </>
    );
  }

  const failed = loadError?.view === view && !loading ? loadError.message : "";
  const shown = shownView === view;
  const messages = [...new Set([error, optionsError, failed].filter(Boolean))];

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {messages.length > 0 && (
        <p className={styles.error} role="alert">
          {messages.join(" ")}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
        {undoId && (
          <button
            type="button"
            className={styles.link}
            disabled={busy}
            autoFocus
            onClick={() => void undo()}
          >
            {text.undo}
          </button>
        )}
      </p>
      <div className={`grid ${styles.grid}`}>
        <Card title={text.list} variant="full">
          <form className={styles.search} role="search" onSubmit={runSearch}>
            <label htmlFor="entries-search">{text.search}</label>
            <div className={styles.searchRow}>
              <input
                id="entries-search"
                type="search"
                value={searchInput}
                maxLength={100}
                placeholder={text.searchPlaceholder}
                aria-describedby="entries-search-hint"
                onChange={(event) => setSearchInput(event.target.value)}
              />
              <button type="submit" className={styles.button}>
                {text.searchButton}
              </button>
              {search && (
                <button type="button" className={styles.button} onClick={clearSearch}>
                  {text.searchClear}
                </button>
              )}
            </div>
            <small id="entries-search-hint" className="muted">
              {text.searchHint}
            </small>
          </form>
          {search ? (
            <p aria-live="polite">
              <strong>{text.searchResults(search.term)}</strong>
            </p>
          ) : (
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
          )}
          {!search && (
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
          )}
          {tags.length > 0 && (
            <label className={styles.tagFilter}>
              {text.tagFilter}
              <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
                <option value="">{text.allTags}</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.id}>
                    {tag.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!shown ? (
            failed ? (
              <button type="button" className={styles.button} onClick={() => void load()}>
                {text.retry}
              </button>
            ) : (
              <p className="muted">{text.loading}</p>
            )
          ) : entries.length === 0 ? (
            <p>{search ? text.emptySearch : tagFilter ? text.emptyTag : text.empty}</p>
          ) : (
            days.map(({ date, items }) => (
              <section key={date} className={styles.day} aria-labelledby={`dia-${date}`}>
                <h3 id={`dia-${date}`}>{dayTitle(date)}</h3>
                <ul className={styles.list}>
                  {items.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        id={rowId(entry)}
                        className={styles.row}
                        aria-haspopup="dialog"
                        onClick={() => {
                          setStatus("");
                          setError("");
                          setOpened({ entry, editing: false });
                        }}
                      >
                        <span className={styles.info}>
                          <strong>{describe(entry)}</strong>
                          <small>
                            {accountNames.get(entry.accountId) ?? text.account}
                            {installmentText(entry)}
                            {editable(entry) && ` · ${categoryText(entry)}`}
                            {tagNames(entry).length > 0 && ` · ${text.tagsOf(tagNames(entry))}`}
                          </small>
                          {!entry.paid && (
                            <small className={styles.pending}>
                              {/* A data igual à do título do dia não se repete. */}
                              {dueText(entry, entry.dueOn === entry.date ? null : entry.dueOn)}
                            </small>
                          )}
                        </span>
                        <Money
                          cents={signedCents(entry)}
                          className={entry.kind === "income" ? "positive" : ""}
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
          {shown && cursor && (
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
      </div>
      {opened && (
        <EntryDialog
          key={`${opened.entry.id}-${opened.editing}`}
          title={opened.editing ? text.editing : describe(opened.entry)}
          returnTo={rowId(opened.entry)}
          onClose={close}
        >
          {opened.editing ? (
            <EntryForm
              client={client}
              accounts={accounts}
              categories={categories}
              tags={tags}
              today={today}
              onTagCreated={(tag) => setTags((current) => [...current, tag])}
              editing={opened.entry}
              onSaved={saved}
              onCancel={close}
            />
          ) : (
            detail(opened.entry)
          )}
        </EntryDialog>
      )}
    </>
  );
}
