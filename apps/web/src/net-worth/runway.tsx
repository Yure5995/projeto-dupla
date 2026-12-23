"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Card, Money } from "../components";
import type { NetWorthClient, NetWorthView, RunwayView } from "./client";
import { netWorthCopy } from "./copy";

const text = netWorthCopy.runway;

function duration({ months, days }: { months: number; days: number }): string {
  const parts = [months > 0 && text.months(months), days > 0 && text.days(days)].filter(Boolean);
  return parts.length > 0 ? parts.join(text.and) : text.lessThanADay;
}

/**
 * Quanto tempo a reserva aguenta sem renda (RF-IDE-78). Só mostra o que a API calculou com o motor.
 * Busca de novo quando o patrimônio muda, porque um investimento novo muda a reserva.
 */
export function Runway({ client, netWorth }: { client: NetWorthClient; netWorth: NetWorthView }) {
  const [view, setView] = useState<RunwayView | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await client.runway();
    if (result.ok) {
      setView(result.value);
      setError("");
    } else {
      // Um número antigo aqui seria pior que nenhum.
      setView(null);
      setError(result.message);
    }
  }, [client]);

  useEffect(() => {
    void load();
  }, [load, netWorth]);

  return (
    <Card title={text.title}>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => void load()}>
            {netWorthCopy.retry}
          </button>
        </>
      ) : !view ? (
        <p>{netWorthCopy.loading}</p>
      ) : (
        <RunwayResult view={view} />
      )}
    </Card>
  );
}

function RunwayResult({ view }: { view: RunwayView }) {
  if (!view.covers)
    return (
      <>
        <p>{text.noExpense}</p>
        <Link className="auth-link" href="/lancamentos/novo">
          {text.addExpense}
        </Link>
      </>
    );
  return (
    <>
      {view.reserve > 0 ? (
        <>
          <strong className="total">{duration(view.covers)}</strong>
          <p>
            <small>{text.hint}</small>
          </p>
        </>
      ) : (
        <p>{text.noReserve}</p>
      )}
      <ul className="rows">
        <li>
          {text.reserve}
          <Money cents={view.reserve} />
        </li>
        <li>
          {text.monthlyExpense}
          <Money cents={view.monthlyExpense} />
        </li>
      </ul>
      <p>
        <small>
          {view.months.length > 0 ? text.average(view.months.length) : text.onlyRecurring}{" "}
          {text.scope}
        </small>
      </p>
    </>
  );
}
