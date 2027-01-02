"use client";

import { formatBRL, simulateCashFlow, todayInSaoPaulo } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import { brDate } from "../entries/money";
import { cashFlowClient, type CashFlowDay, type CashFlowView } from "./client";
import { cashFlowCopy as text } from "./copy";
import styles from "./cash-flow.module.css";
import { WhatIfForm, type WhatIfChange } from "./what-if";

// Tela do fluxo de caixa (M3-07): saldo previsto dia a dia nos próximos 30 dias (RF-FLX-01) e aviso
// do dia em que o saldo fica negativo (RF-FLX-02). As contas vêm prontas da API (M3-06).
// Simular "e se" (M3-08, RF-FLX-05): a conta é do motor (`simulateCashFlow`) e nada é salvo.

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

/** "2026-12-26" → "sexta-feira, 26/12". */
function dayLabel(date: string): string {
  return `${weekday.format(new Date(`${date}T00:00:00Z`))}, ${brDate(date).slice(0, 5)}`;
}

/** A previsão da API com a mudança do "e se" somada pelo motor. */
function simulate(flow: CashFlowView, change: WhatIfChange): CashFlowView {
  const cents = (value: number) => moneyCentsSchema.parse(value);
  const civil = (value: string) => civilDateSchema.parse(value);
  const result = simulateCashFlow(
    {
      opening: cents(flow.opening),
      days: flow.days.map((day) => ({
        date: civil(day.date),
        inflow: cents(day.inflow),
        outflow: cents(day.outflow),
        balance: cents(day.balance),
      })),
      firstNegative: flow.firstNegative === null ? null : civil(flow.firstNegative),
      lowest: { date: civil(flow.lowest.date), balance: cents(flow.lowest.balance) },
    },
    { date: civil(change.date), amount: cents(change.amount) },
  );
  return { ...flow, ...result };
}

/** O que a simulação mudou, numa frase para ler. */
function effectOf(before: CashFlowView, after: CashFlowView): string {
  const w = text.whatIf;
  const lowest = w.lowest(brl(before.lowest.balance), brl(after.lowest.balance));
  const negative =
    after.firstNegative === null
      ? before.firstNegative === null
        ? ""
        : w.noLongerNegative
      : before.firstNegative === null
        ? w.becameNegative(brDate(after.firstNegative))
        : w.stillNegative(brDate(before.firstNegative), brDate(after.firstNegative));
  return negative ? `${lowest} ${negative}` : lowest;
}

/** Dias corridos de `from` até `to`, as duas em "AAAA-MM-DD". */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

// Medidas do gráfico, em unidades do viewBox. O SVG estica na largura do cartão.
const W = 640;
const H = 220;
const TOP = 12;
const BOTTOM = 8;

function Chart({ flow }: { flow: CashFlowView }) {
  const { days } = flow;
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const high = Math.max(0, ...days.map((d) => d.balance));
  const low = Math.min(0, ...days.map((d) => d.balance));
  const span = high - low || 1;
  const plot = H - TOP - BOTTOM;
  const y = (cents: number) => TOP + ((high - cents) / span) * plot;
  const zero = y(0);
  const slot = W / days.length;
  const bar = Math.max(2, slot * 0.7);
  // Marca hoje, o primeiro dia negativo e o último dia. Sem repetir rótulo no mesmo lugar.
  const marks = [...new Set([first.date, flow.firstNegative, last.date])].filter(
    (date): date is string => date !== null,
  );
  const summary = text.chartSummary(
    brDate(first.date),
    brDate(last.date),
    brl(flow.lowest.balance),
    brDate(flow.lowest.date),
  );

  return (
    <>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        preserveAspectRatio="none"
      >
        {days.map((day, i) => {
          const top = Math.min(y(day.balance), zero);
          const height = Math.max(1, Math.abs(y(day.balance) - zero));
          return (
            <rect
              key={day.date}
              className={day.balance < 0 ? styles.negativeBar : styles.positiveBar}
              x={i * slot + (slot - bar) / 2}
              y={top}
              width={bar}
              height={height}
              rx={2}
            >
              <title>{`${brDate(day.date)}: ${brl(day.balance)}`}</title>
            </rect>
          );
        })}
        <line className={styles.zero} x1={0} x2={W} y1={zero} y2={zero} />
      </svg>
      {/* Datas em HTML, fora do SVG: o SVG estica na largura e deformaria o texto no celular. */}
      <div className={styles.axis} aria-hidden="true">
        {marks.map((date) => {
          const i = days.findIndex((d) => d.date === date);
          const edge = i === 0 ? styles.start : i === days.length - 1 ? styles.end : null;
          return (
            <span
              key={date}
              className={`${date === flow.firstNegative ? styles.negativeMark : styles.mark} ${edge ?? styles.middle}`}
              {...(edge ? {} : { style: { left: `${((i * slot + slot / 2) / W) * 100}%` } })}
            >
              {brDate(date).slice(0, 5)}
            </span>
          );
        })}
      </div>
    </>
  );
}

function MovesTable({ days }: { days: CashFlowDay[] }) {
  const moves = days.filter((d) => d.inflow > 0 || d.outflow > 0);
  if (moves.length === 0) return <p>{text.noMoves}</p>;
  return (
    // A tabela rola para o lado no celular: recebe foco e tem nome, para rolar pelo teclado (RNF-QUA-08).
    <div className={styles.tableWrap} role="region" aria-label={text.movesTable} tabIndex={0}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{text.day}</th>
            <th scope="col">{text.inflow}</th>
            <th scope="col">{text.outflow}</th>
            <th scope="col">{text.balance}</th>
          </tr>
        </thead>
        <tbody>
          {moves.map((day) => (
            <tr key={day.date} className={day.balance < 0 ? styles.negativeRow : undefined}>
              <th scope="row">{dayLabel(day.date)}</th>
              <td>{day.inflow > 0 ? brl(day.inflow) : "—"}</td>
              <td>{day.outflow > 0 ? brl(-day.outflow) : "—"}</td>
              <td>{brl(day.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CashFlow() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => cashFlowClient(today), [today]);
  const [flow, setFlow] = useState<CashFlowView | null>(null);
  const [error, setError] = useState("");
  const [change, setChange] = useState<WhatIfChange | null>(null);
  const shown = useMemo(
    () => (flow && change && flow.days.length > 0 ? simulate(flow, change) : flow),
    [flow, change],
  );

  useEffect(() => {
    void client.get(30).then((result) => {
      if (result.ok) setFlow(result.value);
      else setError(result.message);
    });
  }, [client]);

  if (error) {
    return (
      <p className={styles.error} role="alert">
        {error}
      </p>
    );
  }
  if (!flow || !shown) return <p className="muted">{text.loading}</p>;

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {flow.days.length === 0 ? (
        <p>{text.noAccounts}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          <Card title={change ? text.whatIf.summary : text.summary} variant="hero">
            {change && (
              <p className={styles.simulated}>
                {text.whatIf.active(
                  change.amount < 0,
                  brl(Math.abs(change.amount)),
                  brDate(change.date),
                )}
              </p>
            )}
            {shown.firstNegative ? (
              <div className={styles.alert} role="alert">
                <strong>
                  {text.negative(
                    dayLabel(shown.firstNegative),
                    daysBetween(shown.today, shown.firstNegative),
                  )}
                </strong>
                <p>{text.negativeHint}</p>
              </div>
            ) : (
              <p className={styles.ok}>{text.positive}</p>
            )}
            <dl className={styles.numbers}>
              <div>
                <dt>{text.now}</dt>
                <dd>
                  <Money cents={shown.opening} />
                </dd>
              </div>
              <div>
                <dt>{text.lowest(brDate(shown.lowest.date))}</dt>
                <dd>
                  {/* Sem vermelho aqui: no fundo verde do cartão não dá contraste. O aviso já diz. */}
                  <Money cents={shown.lowest.balance} />
                </dd>
              </div>
              <div>
                <dt>{text.end(brDate(shown.days[shown.days.length - 1]!.date))}</dt>
                <dd>
                  <Money cents={shown.days[shown.days.length - 1]!.balance} />
                </dd>
              </div>
            </dl>
          </Card>
          <Card title={text.chart} variant="full">
            <Chart flow={shown} />
            <details className={styles.details}>
              <summary>{text.details}</summary>
              <MovesTable days={shown.days} />
            </details>
          </Card>
          <Card title={text.whatIf.title} variant="full">
            <WhatIfForm
              first={flow.days[0]!.date}
              last={flow.days[flow.days.length - 1]!.date}
              active={change !== null}
              onSimulate={setChange}
              onClear={() => setChange(null)}
            />
            <p className={styles.effect} role="status">
              {change ? effectOf(flow, shown) : ""}
            </p>
          </Card>
        </div>
      )}
    </>
  );
}
