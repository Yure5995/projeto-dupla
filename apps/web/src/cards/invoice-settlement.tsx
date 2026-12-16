"use client";

import { revolvingCost, todayInSaoPaulo } from "@rumo/motor";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Money } from "../components";
import { entriesClient, type AccountOption } from "../entries/client";
import { centsToInput, parseCents } from "../entries/money";
import { cardCopy } from "./copy";
import type { CardView, CardsClient, InvoiceView, Settlement } from "./client";

const text = cardCopy.settlement;

export function InvoiceSettlement({
  card,
  client,
  invoice,
  onSaved,
}: {
  card: CardView;
  client: CardsClient;
  invoice: InvoiceView;
  onSaved: () => Promise<void>;
}) {
  const [mode, setMode] = useState<Settlement["kind"]>("payment");
  const [today] = useState(() => todayInSaoPaulo(new Date()));
  const [accountsClient] = useState(() => entriesClient(today));
  const [accounts, setAccounts] = useState<AccountOption[] | null>(null);
  const [accountError, setAccountError] = useState("");
  const [amountText, setAmountText] = useState(centsToInput(invoice.total));
  const [rateText, setRateText] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<{ signature: string; key: string } | null>(null);
  const amount = parseCents(amountText);
  const partial = mode === "payment" && amount !== null && amount < invoice.total;
  const rate = basisPointsSchema.safeParse(rateText.trim() === "0" ? 0 : parseCents(rateText));
  const quote =
    partial && rate.success && amount > 0
      ? revolvingCost({
          card: { closingDay: card.closingDay, dueDay: card.dueDay },
          month: invoice.month,
          invoiceTotal: moneyCentsSchema.parse(invoice.total),
          payment: moneyCentsSchema.parse(amount),
          monthlyRate: rate.data,
        })
      : null;

  useEffect(() => {
    void accountsClient.accounts().then((result) => {
      if (result.ok) setAccounts(result.value);
      else setAccountError(result.message);
    });
  }, [accountsClient]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const date = String(data.get("date") ?? "");
    if (amount === null || amount <= 0 || amount > invoice.total) return setError(text.badAmount);
    if (!date || date > today) return setError(text.badDate);
    const fromAccountId = String(data.get("fromAccountId") ?? "");
    const description = String(data.get("description") ?? "").trim();
    if (mode === "payment" && !fromAccountId) return setError(text.badAccount);
    if (partial && (!quote || data.get("acceptEstimate") !== "on"))
      return setError(text.acceptEstimate);
    if (mode === "credit" && !description) return setError(text.missingDescription);

    const input: Settlement =
      mode === "payment"
        ? { kind: mode, amount, date, fromAccountId }
        : { kind: mode, amount, date, description };
    const signature = JSON.stringify(input);
    if (request.current?.signature !== signature)
      request.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    const result = await client.settle(card, invoice.month, input, request.current.key);
    if (result.ok) {
      request.current = null;
      setNotice(mode === "payment" ? text.paymentSaved : text.creditSaved);
      setAmountText(centsToInput(invoice.total - amount));
      await onSaved();
    } else setError(result.message);
    setBusy(false);
  }

  return (
    <details>
      <summary>{text.heading}</summary>
      <form className="auth-form card-form" onSubmit={(event) => void save(event)}>
        <fieldset className="auth-form" disabled={busy}>
          <label>
            {text.operation}
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value === "credit" ? "credit" : "payment")}
            >
              <option value="payment">{text.payment}</option>
              <option value="credit">{text.credit}</option>
            </select>
          </label>
          {mode === "payment" ? (
            <label>
              {text.fromAccount}
              <select name="fromAccountId" required defaultValue="">
                <option value="">{accounts ? text.chooseAccount : text.loading}</option>
                {accounts?.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
              {accountError && <small role="alert">{accountError}</small>}
            </label>
          ) : (
            <label>
              {text.description} <input name="description" required maxLength={140} />
            </label>
          )}
          <label>
            {text.amount}{" "}
            <input
              required
              inputMode="decimal"
              value={amountText}
              onChange={(event) => setAmountText(event.target.value)}
            />
          </label>
          <label>
            {text.date}
            <input name="date" type="date" defaultValue={today} max={today} required />
          </label>
          {partial && (
            <>
              <label>
                {text.monthlyRate}{" "}
                <input
                  inputMode="decimal"
                  required
                  placeholder="14,50"
                  value={rateText}
                  onChange={(event) => setRateText(event.target.value)}
                />
              </label>
              {quote && (
                <>
                  <p>
                    {text.outstanding}: <Money cents={quote.unpaid} />. {text.estimatedCost}:{" "}
                    <Money cents={quote.cost} />.
                  </p>
                  <label className="auth-check" key={`${amount}-${rateText}`}>
                    <input name="acceptEstimate" type="checkbox" required /> {text.accept}
                  </label>
                </>
              )}
            </>
          )}
          <button type="submit" disabled={mode === "payment" && !accounts?.length}>
            {busy ? text.saving : text.submit}
          </button>
        </fieldset>
        {error && (
          <p className="card-error" role="alert">
            {error}
          </p>
        )}
        <p role="status">{notice}</p>
      </form>
    </details>
  );
}
