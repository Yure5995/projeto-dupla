"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, Money } from "../components";
import { parseCents } from "../entries/money";
import type { CardView, CardsClient, InvoicesView } from "./client";
import { InvoiceSettlement } from "./invoice-settlement";
import { cardCopy as text } from "./copy";
import { CategorySelect } from "../entries/category-split";
import { entriesClient, type CategoryOption } from "../entries/client";
import styles from "./cards.module.css";

// Faturas do cartão (M2-10, RF-CAR-04): limite disponível, fatura atual e as próximas, com as parcelas.
// O formulário lança a compra (M2-09) para dar para ver a fatura mudar, e serve
// também ao lançamento rápido (#351).

const brDate = (date: string) => date.split("-").reverse().join("/");

export function Invoices({ card, client }: { card: CardView; client: CardsClient }) {
  const [view, setView] = useState<InvoicesView | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await client.invoices(card, 3);
    if (!result.ok) return setError(result.message);
    setError("");
    setView(result.value);
  }, [card, client]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card title={text.invoicesOf(card.name)} variant="full">
      {!view ? (
        <p className="muted">{error || text.loading}</p>
      ) : (
        <>
          <dl className="invoice-limit">
            <div>
              <dt>{text.creditLimit}</dt>
              <dd>
                <Money cents={view.creditLimit} />
              </dd>
            </div>
            <div>
              <dt>{text.used}</dt>
              <dd>
                <Money cents={view.used} />
              </dd>
            </div>
            <div>
              <dt>{text.available}</dt>
              <dd>
                <Money cents={view.available} className={view.available < 0 ? "negative" : ""} />
              </dd>
            </div>
          </dl>
          {view.available < 0 && <p className="card-error">{text.overLimit}</p>}
          <ol className="invoice-list">
            {view.invoices.map((invoice) => (
              <li key={invoice.month} className={`invoice invoice-${invoice.status}`}>
                <div className="invoice-head">
                  <div>
                    <strong>{text.invoiceTitle(invoice.month)}</strong>
                    <small>
                      {text.invoiceDates(brDate(invoice.closesOn), brDate(invoice.dueOn))}
                    </small>
                  </div>
                  <div className="card-list-side">
                    <span className="invoice-status">{text.status[invoice.status]}</span>
                    <Money cents={invoice.total} />
                  </div>
                </div>
                {invoice.items.length === 0 ? (
                  <p className="muted">{text.noItems}</p>
                ) : (
                  <ul className="rows">
                    {invoice.items.map((item) => (
                      <li key={item.entryId}>
                        <span>
                          {item.description ?? text.noDescription}
                          {item.installmentNumber !== null && item.installmentCount !== null && (
                            <small>
                              {" "}
                              · {text.installment(item.installmentNumber, item.installmentCount)}
                            </small>
                          )}
                        </span>
                        <Money cents={item.amount} />
                      </li>
                    ))}
                  </ul>
                )}
                {invoice.total > 0 && invoice.status !== "paid" && (
                  <InvoiceSettlement card={card} client={client} invoice={invoice} onSaved={load} />
                )}
              </li>
            ))}
          </ol>
        </>
      )}
      {error && view && (
        <p className="card-error" role="alert">
          {error}
        </p>
      )}
      {!card.archived && <PurchaseForm client={client} cards={[card]} onSaved={load} />}
    </Card>
  );
}

/** Compra no cartão (M2-09), com a categoria (#351). Com `showCard`, a pessoa escolhe em qual cartão. */
export function PurchaseForm({
  client,
  cards,
  showCard = false,
  onSaved,
}: {
  client: CardsClient;
  /** Pelo menos um. */
  cards: CardView[];
  showCard?: boolean;
  onSaved?: () => Promise<void>;
}) {
  const [optionsClient] = useState(() => entriesClient(todayInSaoPaulo(new Date())));
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void optionsClient.categories().then((result) => {
      if (result.ok) setCategories(result.value);
      else setError(result.message);
    });
  }, [optionsClient]);

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const card = cards.find((item) => item.id === data.get("cardId")) ?? cards[0]!;
    const amount = parseCents(String(data.get("amount") ?? ""));
    const installments = Number(data.get("installments"));
    const date = String(data.get("date") ?? "");
    const description = String(data.get("description") ?? "").trim();
    if (amount === null || amount < 1) return setError(text.badAmount);
    if (!Number.isInteger(installments) || installments < 1 || installments > 99) {
      return setError(text.badInstallments);
    }
    if (amount < installments) return setError(text.badInstallments);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError(text.badDate);
    setBusy(true);
    const result = await client.purchase(card, {
      amount,
      date,
      installments,
      ...(categoryId ? { categoryId } : {}),
      ...(description ? { description } : {}),
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    setStatus(text.purchaseSaved);
    form.reset();
    setCategoryId("");
    await onSaved?.();
  }

  return (
    <form
      className={`auth-form card-form ${styles.form}`}
      method="post"
      onSubmit={(event) => void buy(event)}
      onInput={() => setError("")}
    >
      {showCard ? (
        <label>
          {text.purchaseCard}
          <select name="cardId" required defaultValue={cards[0]?.id}>
            {cards.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <h3>{text.purchaseTitle}</h3>
      )}
      <label>
        {text.purchaseAmount}
        <input name="amount" required inputMode="decimal" placeholder="89,90" />
      </label>
      <div className="card-days">
        <label>
          {text.purchaseDate}
          <input name="date" type="date" required defaultValue={todayInSaoPaulo(new Date())} />
        </label>
        <label>
          {text.purchaseInstallments}
          <input
            name="installments"
            type="number"
            min={1}
            max={99}
            step={1}
            defaultValue={1}
            required
          />
        </label>
      </div>
      <small className="muted">{text.purchaseInstallmentsHint}</small>
      <label>
        {text.purchaseCategory}
        <CategorySelect
          kind="expense"
          categories={categories}
          value={categoryId}
          onChange={setCategoryId}
        />
      </label>
      <label>
        {text.purchaseDescription}
        <input
          name="description"
          maxLength={140}
          placeholder={text.purchaseDescriptionPlaceholder}
        />
      </label>
      {error && (
        <p className="card-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? text.saving : text.purchaseSave}
      </button>
      <p className="auth-status" role="status">
        {status}
      </p>
    </form>
  );
}
