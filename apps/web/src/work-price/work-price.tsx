"use client";

import { formatBRL, workPrice, type WorkPrice as Result } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useState, type FormEvent } from "react";
import { Card } from "../components";
import { parseCents } from "../entries/money";
import { monthlyIncome } from "./client";
import { workPriceCopy as text } from "./copy";

function duration({ days, hours, minutes }: Result): string {
  const parts = [
    days > 0 && text.days(days),
    hours > 0 && text.hours(hours),
    minutes > 0 && text.minutes(minutes),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(text.and) : text.lessThanAMinute;
}

/** Inteiro entre 1 e `max`, ou `null`. */
function wholeUpTo(input: string, max: number): number | null {
  const value = Number(input);
  return Number.isInteger(value) && value >= 1 && value <= max ? value : null;
}

/**
 * Preço em horas de trabalho (RF-IDE-60). A conta é do motor. A renda vem preenchida com a média da
 * pessoa e pode ser trocada; sem renda ou sem conta, ela digita. Nada do que se digita aqui é guardado.
 */
export function WorkPrice() {
  const [known, setKnown] = useState<number | null>(null);
  // `null` enquanto a pessoa não mexe no campo: a renda que chega depois não apaga o que ela digitou.
  const [typed, setTyped] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void monthlyIncome().then((value) => {
      if (active) setKnown(value);
    });
    return () => {
      active = false;
    };
  }, []);

  const filled = known === null ? "" : formatBRL(moneyCentsSchema.parse(known));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    const data = new FormData(event.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "");
    const price = parseCents(read("price"));
    const income = parseCents(read("income"));
    const hoursPerDay = wholeUpTo(read("hoursPerDay"), 24);
    const daysPerWeek = wholeUpTo(read("daysPerWeek"), 7);
    if (price === null) return setError(text.badPrice);
    if (income === null) return setError(text.badIncome);
    if (hoursPerDay === null) return setError(text.badHours);
    if (daysPerWeek === null) return setError(text.badDays);
    setError("");
    setResult(
      workPrice({
        price: moneyCentsSchema.parse(price),
        monthlyIncome: moneyCentsSchema.parse(income),
        hoursPerDay,
        daysPerWeek,
      }),
    );
  }

  return (
    <Card title={text.title}>
      <p className="muted">{text.intro}</p>
      <form
        className="auth-form"
        method="post"
        noValidate
        onSubmit={submit}
        onInput={() => {
          setError("");
          setResult(null);
        }}
      >
        <label>
          {text.price}
          <input name="price" inputMode="decimal" placeholder="R$ 350,00" />
        </label>
        <label>
          {text.income}
          <input
            name="income"
            inputMode="decimal"
            placeholder="R$ 2.500,00"
            value={typed ?? filled}
            onChange={(event) => setTyped(event.target.value)}
            aria-describedby="work-price-income"
          />
        </label>
        <small id="work-price-income">
          {typed === null && known !== null ? text.incomeFilled : text.incomeEmpty}
        </small>
        <label>
          {text.hoursPerDay}
          <input name="hoursPerDay" type="number" min={1} max={24} defaultValue={8} />
        </label>
        <label>
          {text.daysPerWeek}
          <input name="daysPerWeek" type="number" min={1} max={7} defaultValue={5} />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="auth-link">
          {text.submit}
        </button>
      </form>
      <div aria-live="polite">
        {result && (
          <>
            <p>
              <strong>{text.cost(duration(result))}</strong>
            </p>
            <p className="muted">{text.hourly(formatBRL(result.hourlyIncome))}</p>
          </>
        )}
      </div>
    </Card>
  );
}
