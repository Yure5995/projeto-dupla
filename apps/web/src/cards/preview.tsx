"use client";

import { useState, type FormEvent } from "react";
import { Card, Money, MoneyList } from "../components";
import { cardCopy as text } from "./copy";

type Invoice = { month: string; remaining: number };
type PreviewCard = {
  name: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  current: Invoice | null;
  future: Invoice[];
};

const initialCard: PreviewCard = {
  name: text.example,
  creditLimit: 350_000,
  closingDay: 22,
  dueDay: 8,
  current: { month: "Dezembro de 2026", remaining: 63_820 },
  future: [
    { month: "Janeiro de 2027", remaining: 18_000 },
    { month: "Fevereiro de 2027", remaining: 18_000 },
  ],
};

function parseCents(input: string): number | null {
  if (!/^\d{1,9}(,\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(",");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function CardPreview() {
  const [cards, setCards] = useState<PreviewCard[]>([initialCard]);
  const [selected, setSelected] = useState(initialCard.name);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const card = cards.find(({ name }) => name === selected) ?? initialCard;
  const committed = card.future.reduce(
    (sum, invoice) => sum + invoice.remaining,
    card.current?.remaining ?? 0,
  );

  function addCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const limit = parseCents(String(data.get("limit") ?? "").trim());
    if (!name) return setError(text.badName);
    if (limit === null) return setError(text.badLimit);
    if (
      cards.some((item) => item.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))
    ) {
      return setError(text.duplicate);
    }
    setCards([
      ...cards,
      {
        name,
        creditLimit: limit,
        closingDay: Number(data.get("closingDay")),
        dueDay: Number(data.get("dueDay")),
        current: null,
        future: [],
      },
    ]);
    setSelected(name);
    setError("");
    setStatus(text.saved);
    form.reset();
  }

  return (
    <>
      <p className="muted">{text.notice}</p>
      <div className="grid cards-grid">
        <Card title={text.selected} variant="hero">
          <select
            aria-label={text.selected}
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
          >
            {cards.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <p>{text.available}</p>
          <Money cents={card.creditLimit - committed} className="total" />
          <small>{text.dates(card.closingDay, card.dueDay)}</small>
        </Card>
        <Card title={text.invoice}>
          {card.current ? (
            <MoneyList entries={[{ label: card.current.month, cents: card.current.remaining }]} />
          ) : (
            <p>{text.noCurrent}</p>
          )}
        </Card>
        <Card title={text.future} variant="full">
          {card.future.length ? (
            <MoneyList
              entries={card.future.map(({ month, remaining }) => ({
                label: month,
                cents: remaining,
              }))}
            />
          ) : (
            <p>{text.noFuture}</p>
          )}
        </Card>
        <Card title={text.add} variant="full">
          <form
            className="auth-form card-form"
            method="post"
            onSubmit={addCard}
            onInput={() => setError("")}
          >
            <label>
              {text.name}
              <input name="name" required maxLength={60} />
            </label>
            <label>
              {text.limit}
              <input name="limit" required inputMode="decimal" placeholder="1200,50" />
            </label>
            <div className="card-days">
              <label>
                {text.closing}
                <input name="closingDay" type="number" min={1} max={31} step={1} required />
              </label>
              <label>
                {text.due}
                <input name="dueDay" type="number" min={1} max={31} step={1} required />
              </label>
            </div>
            {error && (
              <p className="card-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="auth-link">
              {text.add}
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
