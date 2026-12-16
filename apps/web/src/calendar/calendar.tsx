"use client";

import { useEffect, useState } from "react";
import { call } from "../entries/client";
import { calendarCopy as text } from "./copy";
import styles from "./calendar.module.css";

interface CalendarItem {
  id: string;
  kind: "income" | "expense";
  amount: number;
  description: string | null;
  dueOn: string;
  status: "paid" | "overdue" | "pending";
  paidOn: string | null;
  version: number;
}

interface CalendarPage {
  items: CalendarItem[];
  nextCursor: string | null;
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

function loadMonth(month: string, cursor?: string) {
  return call<CalendarPage>(
    "GET",
    "/calendar?" + new URLSearchParams({ month, ...(cursor ? { cursor } : {}) }),
  );
}

export function Calendar({ today }: { today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  return (
    <>
      <label className={styles.month}>
        {text.month}
        <input
          type="month"
          value={month}
          onChange={(event) => event.target.value && setMonth(event.target.value)}
        />
      </label>
      <Month key={month} month={month} today={today} />
    </>
  );
}

function Month({ month, today }: { month: string; today: string }) {
  const [page, setPage] = useState<CalendarPage | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void loadMonth(month).then((result) => {
      if (!active) return;
      if (result.ok) setPage(result.value);
      else setError(result.message);
    });
    return () => {
      active = false;
    };
  }, [month, attempt]);

  async function more(cursor: string) {
    setBusy(true);
    setError("");
    const result = await loadMonth(month, cursor);
    if (result.ok) {
      setPage((current) => ({
        ...result.value,
        items: [...(current?.items ?? []), ...result.value.items],
      }));
    } else setError(result.message);
    setBusy(false);
  }

  async function settle(item: CalendarItem) {
    setBusy(true);
    setError("");
    setMessage("");
    const result = await call<unknown>("PATCH", "/calendar/" + item.id + "/settle", {
      paidOn: today,
      version: item.version,
    });
    if (result.ok) {
      setPage(
        (current) =>
          current && {
            ...current,
            items: current.items.map((row) =>
              row.id === item.id ? { ...row, status: "paid", paidOn: today } : row,
            ),
          },
      );
      setMessage(text.updated);
    } else {
      setError(result.message);
      setAttempt((value) => value + 1);
    }
    setBusy(false);
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <p role="status">{message}</p>
      {!page && !error && <p role="status">{text.loading}</p>}
      {!page && error && (
        <button
          className={styles.action}
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          {text.retry}
        </button>
      )}
      {page?.items.length === 0 && <p>{text.empty}</p>}
      {!!page?.items.length && (
        <ul className="rows">
          {page.items.map((item) => {
            const income = item.kind === "income";
            const label = income ? text.income : text.payout;
            const status =
              item.status === "paid" ? (income ? text.received : text.paid) : text[item.status];
            return (
              <li key={item.id}>
                <div className={styles.itemDetails}>
                  <strong>{item.description ?? label}</strong>
                  <p>
                    {label} · {currency.format(item.amount / 100)} ·{" "}
                    <time dateTime={item.dueOn}>{date.format(new Date(item.dueOn))}</time>
                  </p>
                  <p>
                    {item.status === "overdue" ? <strong>{status}</strong> : status}
                    {item.paidOn && (
                      <>
                        {" "}
                        · <time dateTime={item.paidOn}>{date.format(new Date(item.paidOn))}</time>
                      </>
                    )}
                  </p>
                </div>
                {item.status !== "paid" && (
                  <button
                    className={styles.action}
                    disabled={busy}
                    onClick={() => void settle(item)}
                  >
                    {income ? text.receive : text.pay}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {page?.nextCursor && (
        <button
          className={styles.action}
          disabled={busy}
          onClick={() => void more(page.nextCursor!)}
        >
          {text.more}
        </button>
      )}
    </>
  );
}
