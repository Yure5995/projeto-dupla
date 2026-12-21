"use client";

import { formatBRL, invoiceForPurchase, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Card, Money } from "../components";
import { cardsClient, type CardView } from "./client";
import { cardCopy as text } from "./copy";
import { Invoices } from "./invoices";

// Cadastro e lista de cartões (M2-08, RF-CAR-01). As faturas e o limite disponível abrem por cartão (M2-10).

/** "1.200,50" ou "1200,5" em centavos; `null` se não for um valor em reais. */
export function parseCents(input: string): number | null {
  const plain = input.trim().replace(/\./g, "");
  if (!/^\d{1,10}(,\d{1,2})?$/.test(plain)) return null;
  const [whole = "0", fraction = ""] = plain.split(",");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function parseCreditLimit(input: string): number | null {
  const amount = input.trim().replace(/^R\$\s*/, "");
  return /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(amount) ? parseCents(amount) : null;
}

const brDate = (date: string) => date.split("-").reverse().join("/");

function parseDay(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^\d{1,2}$/.test(value)) return null;
  const day = Number(value);
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}

const billingDays = [
  { name: "closingDay", label: text.closing },
  { name: "dueDay", label: text.due },
];

function NextInvoice({ card }: { card: CardView }) {
  const invoice = invoiceForPurchase(
    { closingDay: card.closingDay, dueDay: card.dueDay },
    todayInSaoPaulo(new Date()),
  );
  return <small>{text.invoice(brDate(invoice.closesOn), brDate(invoice.dueOn))}</small>;
}

/** `openCard`: o cartão que já abre com as faturas à vista. */
export function Cards({ openCard = null }: { openCard?: string | null }) {
  const client = useMemo(() => cardsClient(), []);
  const [cards, setCards] = useState<CardView[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(openCard);
  const open = cards.find((card) => card.id === openId) ?? null;

  useEffect(() => {
    void client.list().then((result) => {
      if (result.ok) setCards(result.value);
      else setError(result.message);
    });
  }, [client]);

  // Quem veio de um lançamento cai direto nas faturas, que ficam abaixo da lista de cartões.
  const arrived = openCard !== null && cards.some((card) => card.id === openCard);
  useEffect(() => {
    if (arrived) document.getElementById("faturas")?.focus();
  }, [arrived]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const creditLimit = parseCreditLimit(String(data.get("limit") ?? ""));
    const closingDay = parseDay(data.get("closingDay"));
    const dueDay = parseDay(data.get("dueDay"));
    if (!name) return setError(text.badName);
    if (creditLimit === null) return setError(text.badLimit);
    if (closingDay === null || dueDay === null) return setError(text.badDay);
    setBusy(true);
    const result = await client.create({ name, creditLimit, closingDay, dueDay });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setCards((current) => [...current, result.value]);
    setError("");
    setStatus(text.saved(result.value.name));
    form.reset();
  }

  async function archive(card: CardView) {
    setBusy(true);
    const result = await client.archive(card);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setCards((current) => current.filter((item) => item.id !== card.id));
    setStatus(text.archived(card.name));
  }

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div className="grid cards-grid">
        <Card title={text.list} variant="full">
          {cards.length === 0 ? (
            <p>{text.empty}</p>
          ) : (
            <ul className="card-list">
              {cards.map((card) => (
                <li key={card.id}>
                  <div>
                    <strong>{card.name}</strong>
                    <small>{text.dates(card.closingDay, card.dueDay)}</small>
                    <NextInvoice card={card} />
                  </div>
                  <div className="card-list-side">
                    <span className="muted">{text.creditLimit}</span>
                    <Money cents={card.creditLimit} />
                    <button
                      type="button"
                      aria-expanded={openId === card.id}
                      onClick={() => setOpenId(openId === card.id ? null : card.id)}
                    >
                      {openId === card.id ? text.hideInvoices : text.showInvoices}
                    </button>
                    <button type="button" disabled={busy} onClick={() => void archive(card)}>
                      {text.archive}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {open && (
          <div id="faturas" className="full" tabIndex={-1}>
            <Invoices key={open.id} card={open} client={client} />
          </div>
        )}
        <Card title={text.add} variant="full">
          <form
            className="auth-form card-form"
            method="post"
            onSubmit={(event) => void add(event)}
            onInput={() => setError("")}
          >
            <label>
              {text.name}
              <input name="name" required maxLength={80} placeholder={text.namePlaceholder} />
            </label>
            <label>
              {text.limit}
              <input
                name="limit"
                required
                inputMode="decimal"
                placeholder={text.limitPlaceholder}
                onBlur={({ currentTarget }) => {
                  const cents = parseCreditLimit(currentTarget.value);
                  if (cents !== null)
                    currentTarget.value = formatBRL(moneyCentsSchema.parse(cents));
                }}
              />
            </label>
            <div className="card-days">
              {billingDays.map(({ name, label }) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    pattern="0?[1-9]|[12][0-9]|3[01]"
                    placeholder={text.dayPlaceholder}
                    aria-describedby="card-days-hint"
                    required
                    onInput={({ currentTarget }) => {
                      currentTarget.value = currentTarget.value.replace(/\D/g, "");
                    }}
                    onPaste={(event) => {
                      event.preventDefault();
                      const day = event.clipboardData.getData("text").trim();
                      if (parseDay(day) === null) return setError(text.badDay);
                      event.currentTarget.value = day;
                      setError("");
                    }}
                    onBlur={({ currentTarget }) => {
                      const day = parseDay(currentTarget.value);
                      if (day !== null) currentTarget.value = String(day).padStart(2, "0");
                    }}
                  />
                </label>
              ))}
            </div>
            <small id="card-days-hint" className="muted">
              {text.daysHint}
            </small>
            {error && (
              <p className="card-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="auth-link" disabled={busy}>
              {busy ? text.saving : text.add}
            </button>
            <p className="auth-status" role="status">
              {status}
            </p>
          </form>
        </Card>
      </div>
    </>
  );
}
