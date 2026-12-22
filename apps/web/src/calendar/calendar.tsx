"use client";

import { useEffect, useState } from "react";
import { Card, Money } from "../components";
import { call } from "../entries/client";
import { addMonths, monthLabel } from "../entries/money";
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
      <nav className={styles.months} aria-label={monthLabel(month)}>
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
      <Month key={month} month={month} today={today} />
    </>
  );
}

const groups = ["overdue", "pending", "paid"] as const;

function Item({
  item,
  busy,
  onSettle,
}: {
  item: CalendarItem;
  busy: boolean;
  onSettle: (item: CalendarItem) => void;
}) {
  const income = item.kind === "income";
  const label = income ? text.income : text.payout;
  const name = item.description ?? label;
  const action = income ? text.receive : text.pay;
  return (
    <li>
      <div className={styles.details}>
        <strong>{name}</strong>
        <small>
          {label} · {item.status === "overdue" ? text.wasDue : text.due}{" "}
          <time dateTime={item.dueOn}>{date.format(new Date(item.dueOn))}</time>
        </small>
        {item.paidOn && (
          <small>
            {income ? text.received : text.paid}{" "}
            <time dateTime={item.paidOn}>{date.format(new Date(item.paidOn))}</time>
          </small>
        )}
      </div>
      <div className={styles.side}>
        <Money cents={item.amount} className={income ? "positive" : ""} />
        {item.status !== "paid" && (
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            aria-label={`${action}: ${name}`}
            onClick={() => onSettle(item)}
          >
            {action}
          </button>
        )}
      </div>
    </li>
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
      {error && (
        <p className="card-error" role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {!page && !error ? text.loading : message}
      </p>
      {!page && error && (
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            setError("");
            setAttempt((value) => value + 1);
          }}
        >
          {text.retry}
        </button>
      )}
      {page?.items.length === 0 && (
        <Card title={text.emptyTitle}>
          <p>{text.empty}</p>
        </Card>
      )}
      <div className={styles.groups}>
        {groups.map((status) => {
          const items = page?.items.filter((item) => item.status === status) ?? [];
          if (items.length === 0) return null;
          return (
            <section
              key={status}
              className={`card ${styles[status]}`}
              aria-labelledby={`calendar-${status}`}
            >
              <h2 id={`calendar-${status}`}>{text.groups[status]}</h2>
              <ul className={styles.items}>
                {items.map((item) => (
                  <Item
                    key={item.id}
                    item={item}
                    busy={busy}
                    onSettle={(row) => void settle(row)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {page?.nextCursor && (
        <button
          type="button"
          className={styles.button}
          disabled={busy}
          onClick={() => void more(page.nextCursor!)}
        >
          {text.more}
        </button>
      )}
    </>
  );
}
