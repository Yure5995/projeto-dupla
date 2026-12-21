"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import {
  entriesClient,
  type AccountOption,
  type CategoryOption,
  type EntryView,
} from "../entries/client";
import { brDate } from "../entries/money";
import {
  isUntouched,
  recurrencesClient,
  type RecurrenceView,
  type SubscriptionList,
  type SubscriptionSuggestion,
} from "./client";
import { recurrencesCopy as text } from "./copy";
import { EditForm } from "./edit-form";
import { RecurrenceForm } from "./recurrence-form";
import styles from "./recurrences.module.css";

// Tela de contas recorrentes (M2-18, RF-LAN-06, RNF-DAD-08): a lista, os lançamentos de cada uma com
// "só esta" ou "esta e as próximas", apagar com confirmação e cadastrar. Usa as rotas do M2-07.
// Assinaturas (M3-27, RF-ASS-01): marcar um gasto como assinatura e ver a lista com o total por mês e
// por ano. Possíveis assinaturas (M3-28, RF-ASS-02): o que se repete nos extratos importados, com a
// pergunta "é uma assinatura?".

type Data = {
  recurrences: RecurrenceView[];
  subscriptions: SubscriptionList;
  suggestions: SubscriptionSuggestion[];
  accounts: AccountOption[];
  categories: CategoryOption[];
};
type Opened = { id: string; entries: EntryView[] | null };

/** Onde o formulário de editar está aberto: num lançamento ou "da próxima data em diante". */
const FROM_NEXT = "next";

const signed = (kind: "expense" | "income", amount: number) =>
  kind === "expense" ? -amount : amount;

export function Recurrences() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => recurrencesClient(today), [today]);
  const [data, setData] = useState<Data | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const options = entriesClient(today);
    const [recurrences, subscriptions, suggestions, accounts, categories] = await Promise.all([
      client.list(),
      client.subscriptions(),
      client.suggestions(),
      options.accounts(),
      options.categories(),
    ]);
    if (!recurrences.ok) return setError(recurrences.message);
    if (!subscriptions.ok) return setError(subscriptions.message);
    if (!suggestions.ok) return setError(suggestions.message);
    if (!accounts.ok) return setError(accounts.message);
    if (!categories.ok) return setError(categories.message);
    setData({
      recurrences: recurrences.value,
      subscriptions: subscriptions.value,
      suggestions: suggestions.value,
      accounts: accounts.value,
      categories: categories.value,
    });
  }, [client, today]);

  useEffect(() => {
    void load();
  }, [load]);

  function reset() {
    setEditing(null);
    setRemoving(null);
    setError("");
    setStatus("");
  }

  async function retry() {
    setError("");
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function open(id: string) {
    setOpened({ id, entries: null });
    const result = await client.entries(id);
    // A pessoa pode ter aberto outra conta enquanto esta carregava.
    if (!result.ok) {
      setOpened((current) => (current?.id === id ? null : current));
      return setError(result.message);
    }
    setOpened((current) => (current?.id === id ? { id, entries: result.value } : current));
  }

  async function created(recurrence: RecurrenceView) {
    reset();
    setFormKey((key) => key + 1);
    const name = nameOf(recurrence);
    setStatus(recurrence.nextOccurrence ? text.created(name) : text.createdEnded(name));
    await load();
  }

  async function edited(openId: string, message: string) {
    reset();
    setStatus(message);
    await Promise.all([load(), open(openId)]);
  }

  async function stop(recurrence: RecurrenceView) {
    setBusy(true);
    const result = await client.stop(recurrence.id);
    setBusy(false);
    reset();
    if (!result.ok) return setError(result.message);
    setStatus(text.removed(nameOf(recurrence)));
    setOpened(null);
    await load();
  }

  async function toggleSubscription(recurrence: RecurrenceView) {
    const isSubscription = !recurrence.isSubscription;
    setBusy(true);
    const result = await client.markSubscription(recurrence.id, {
      version: recurrence.version,
      isSubscription,
    });
    setBusy(false);
    reset();
    if (!result.ok) return setError(result.message);
    const name = nameOf(recurrence);
    setStatus(isSubscription ? text.marked(name) : text.unmarked(name));
    await load();
  }

  async function answer(suggestion: SubscriptionSuggestion, isSubscription: boolean) {
    setBusy(true);
    const result = isSubscription
      ? await client.acceptSuggestion(suggestion.key)
      : await client.dismissSuggestion(suggestion.key);
    setBusy(false);
    reset();
    if (!result.ok) return setError(result.message);
    const name = suggestion.description;
    setStatus(isSubscription ? text.accepted(name) : text.dismissed(name));
    await load();
  }

  function categoryName(id: string | null): string | undefined {
    return data?.categories.flatMap((c) => [c, ...c.children]).find((c) => c.id === id)?.name;
  }

  const nameOf = (item: RecurrenceView | EntryView, fallback?: string) =>
    item.description ??
    categoryName(item.categoryId) ??
    fallback ??
    (item.kind === "income" ? text.kinds.income : text.kinds.expense);

  function details(recurrence: RecurrenceView): string {
    const account = data?.accounts.find((a) => a.id === recurrence.accountId)?.name;
    return [
      ...(recurrence.isSubscription ? [text.subscriptionTag] : []),
      text.every[recurrence.frequency](recurrence.interval),
      account ?? text.currentAccount,
      categoryName(recurrence.categoryId) ?? text.noCategory,
      ...(recurrence.endDate ? [text.until(brDate(recurrence.endDate))] : []),
      ...(recurrence.count === null
        ? []
        : [text.times(recurrence.count, brDate(recurrence.startDate))]),
    ].join(" · ");
  }

  function editForm(recurrence: RecurrenceView, entry: EntryView | null, from: string) {
    if (!data || editing !== (entry?.id ?? FROM_NEXT)) return null;
    return (
      <EditForm
        client={client}
        recurrence={recurrence}
        entry={entry}
        from={from}
        name={nameOf(entry ?? recurrence)}
        accounts={data.accounts}
        categories={data.categories}
        onSaved={(openId, message) => void edited(openId, message)}
        onCancel={() => setEditing(null)}
      />
    );
  }

  function editButton(key: string, name: string, date: string) {
    return (
      <button
        type="button"
        className={styles.button}
        aria-label={text.editLabel(name, brDate(date))}
        aria-expanded={editing === key}
        onClick={() => {
          reset();
          setEditing(key);
        }}
      >
        {text.edit}
      </button>
    );
  }

  function entryRow(recurrence: RecurrenceView, entry: EntryView) {
    const name = nameOf(entry, nameOf(recurrence));
    const income = entry.kind === "income";
    const state = entry.paid
      ? income
        ? text.received
        : text.paid
      : income
        ? text.toReceive
        : text.toPay;
    return (
      <li key={entry.id}>
        <div className={styles.row}>
          <div className={styles.info}>
            <strong>{brDate(entry.date)}</strong>
            <small>{state}</small>
          </div>
          <div className={styles.side}>
            <Money
              cents={signed(recurrence.kind, entry.amount)}
              className={income ? "positive" : ""}
            />
            {editButton(entry.id, name, entry.date)}
          </div>
        </div>
        {editForm(recurrence, entry, entry.date)}
      </li>
    );
  }

  function entriesOf(recurrence: RecurrenceView, entries: EntryView[] | null) {
    if (entries === null) return <p className="muted">{text.loading}</p>;
    const next = recurrence.nextOccurrence;
    // Conta anual, por exemplo: a próxima data está além dos meses que a API já gerou.
    const showNext = next !== null && !entries.some(isUntouched);
    return (
      <section className={styles.entries} aria-label={text.entries(nameOf(recurrence))}>
        <p className="muted">{text.entriesHint}</p>
        {entries.length === 0 && <p>{text.noEntries}</p>}
        <ul className={styles.list}>
          {entries.map((entry) => entryRow(recurrence, entry))}
          {showNext && (
            <li>
              <div className={styles.row}>
                <strong>{text.fromNext(brDate(next))}</strong>
                {editButton(FROM_NEXT, nameOf(recurrence), next)}
              </div>
              {editForm(recurrence, null, next)}
            </li>
          )}
        </ul>
      </section>
    );
  }

  function recurrenceRow(recurrence: RecurrenceView) {
    const name = nameOf(recurrence);
    const isOpen = opened?.id === recurrence.id;
    return (
      <li key={recurrence.id}>
        <div className={styles.row}>
          <div className={styles.info}>
            <strong>{name}</strong>
            <small>{details(recurrence)}</small>
            {recurrence.nextOccurrence && (
              <small>{text.next(brDate(recurrence.nextOccurrence))}</small>
            )}
          </div>
          <div className={styles.side}>
            <Money
              cents={signed(recurrence.kind, recurrence.amount)}
              className={recurrence.kind === "income" ? "positive" : ""}
            />
            <div className={styles.rowActions}>
              {recurrence.kind === "expense" && (
                <button
                  type="button"
                  className={styles.button}
                  disabled={busy}
                  aria-label={
                    recurrence.isSubscription ? text.unmarkLabel(name) : text.markLabel(name)
                  }
                  onClick={() => void toggleSubscription(recurrence)}
                >
                  {recurrence.isSubscription ? text.unmark : text.mark}
                </button>
              )}
              <button
                type="button"
                className={styles.button}
                aria-expanded={isOpen}
                aria-label={isOpen ? text.hideLabel(name) : text.showLabel(name)}
                onClick={() => {
                  reset();
                  if (isOpen) setOpened(null);
                  else void open(recurrence.id);
                }}
              >
                {isOpen ? text.hide : text.show}
              </button>
              <button
                type="button"
                className={styles.button}
                aria-expanded={removing === recurrence.id}
                aria-label={text.removeLabel(name)}
                onClick={() => {
                  reset();
                  setRemoving(recurrence.id);
                }}
              >
                {text.remove}
              </button>
            </div>
          </div>
        </div>
        {removing === recurrence.id && (
          <div className={styles.confirm} role="group" aria-label={text.removeQuestion(name)}>
            <strong>{text.removeQuestion(name)}</strong>
            <p>{text.removeHint}</p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => void stop(recurrence)}
              >
                {text.removeConfirm}
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                autoFocus
                onClick={() => setRemoving(null)}
              >
                {text.cancel}
              </button>
            </div>
          </div>
        )}
        {isOpen && entriesOf(recurrence, opened.entries)}
      </li>
    );
  }

  function suggestionsCard(suggestions: SubscriptionSuggestion[]) {
    return (
      <Card title={text.suggestions} variant="full">
        <p className="muted">{text.suggestionsIntro}</p>
        <ul className={styles.list} aria-label={text.suggestionsLabel}>
          {suggestions.map((suggestion) => {
            const name = suggestion.description;
            return (
              <li key={suggestion.key}>
                <div className={styles.row}>
                  <div className={styles.info}>
                    <strong>{text.suggestionQuestion(name)}</strong>
                    <small>
                      {text.every[suggestion.frequency](1)} · <Money cents={suggestion.amount} />
                    </small>
                    <small>{text.charged(suggestion.charges, brDate(suggestion.lastDate))}</small>
                    <small>
                      {suggestion.recurrenceId
                        ? text.suggestionHintMark
                        : text.suggestionHint(brDate(suggestion.nextDate))}
                    </small>
                  </div>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy}
                      aria-label={text.yesLabel(name)}
                      onClick={() => void answer(suggestion, true)}
                    >
                      {text.yes}
                    </button>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy}
                      aria-label={text.noLabel(name)}
                      onClick={() => void answer(suggestion, false)}
                    >
                      {text.no}
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    );
  }

  function subscriptionsCard(list: SubscriptionList) {
    return (
      <Card title={text.subscriptions} variant="full">
        <p className="muted">{text.subscriptionsIntro}</p>
        <dl className={styles.totals}>
          <div>
            <dt>{text.perMonth}</dt>
            <dd>
              <Money cents={list.monthlyTotal} />
            </dd>
          </div>
          <div>
            <dt>{text.perYear}</dt>
            <dd>
              <Money cents={list.yearlyTotal} />
            </dd>
          </div>
        </dl>
        <p className="muted">{text.totalsHint(brDate(list.from), brDate(list.to))}</p>
        {list.items.length === 0 ? (
          <p>{text.subscriptionsEmpty}</p>
        ) : (
          <ul className={styles.list} aria-label={text.subscriptions}>
            {list.items.map((subscription) => (
              <li key={subscription.id}>
                <div className={styles.row}>
                  <div className={styles.info}>
                    <strong>{nameOf(subscription)}</strong>
                    <small>
                      {text.every[subscription.frequency](subscription.interval)} ·{" "}
                      <Money cents={subscription.amount} />
                    </small>
                    {subscription.nextOccurrence && (
                      <small>{text.next(brDate(subscription.nextOccurrence))}</small>
                    )}
                  </div>
                  <div className={styles.side}>
                    <Money cents={subscription.monthlyAmount} />
                    <small>{text.perMonthShort}</small>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }

  return (
    <>
      <p>{text.intro}</p>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>
      {data === null && error ? (
        <button
          type="button"
          className={styles.button}
          disabled={busy}
          onClick={() => void retry()}
        >
          {text.retry}
        </button>
      ) : data === null ? (
        <p className="muted">{text.loading}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          {data.suggestions.length > 0 && suggestionsCard(data.suggestions)}
          {subscriptionsCard(data.subscriptions)}
          <Card title={text.list} variant="full">
            {data.recurrences.length === 0 ? (
              <p>{text.empty}</p>
            ) : (
              <ul className={styles.list}>{data.recurrences.map(recurrenceRow)}</ul>
            )}
          </Card>
          <Card title={text.add} variant="full">
            <RecurrenceForm
              key={formKey}
              client={client}
              accounts={data.accounts}
              categories={data.categories}
              today={today}
              onSaved={(recurrence) => void created(recurrence)}
            />
          </Card>
        </div>
      )}
    </>
  );
}
