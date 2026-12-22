"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Card, Money } from "../components";
import { parseCents } from "../entries/money";
import type { CardView, CardsClient, InvoicesView } from "./client";
import { InvoiceSettlement } from "./invoice-settlement";
import { cardCopy as text } from "./copy";

// Faturas do cartão (M2-10, RF-CAR-04): limite disponível, fatura atual e as próximas, com as parcelas.
// O formulário lança a compra (M2-09) para dar para ver a fatura mudar; o "+" de lançamento rápido é do M2-12.

const brDate = (date: string) => date.split("-").reverse().join("/");

export function Invoices({ card, client }: { card: CardView; client: CardsClient }) {
  const [view, setView] = useState<InvoicesView | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.invoices(card, 3);
    if (result.ok) setView(result.value);
    else setError(result.message);
  }, [card, client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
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
      ...(description ? { description } : {}),
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    setStatus(text.purchaseSaved);
    form.reset();
    await load();
  }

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
      <form
        className="auth-form card-form"
        method="post"
        onSubmit={(event) => void buy(event)}
        onInput={() => setError("")}
      >
        <h3>{text.purchaseTitle}</h3>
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
          {text.purchaseDescription}
          <input
            name="description"
            maxLength={140}
            placeholder={text.purchaseDescriptionPlaceholder}
          />
        </label>
        {error && view && (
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
    </Card>
  );
}
