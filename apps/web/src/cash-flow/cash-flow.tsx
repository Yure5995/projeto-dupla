"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import { brDate } from "../entries/money";
import { cashFlowClient, type CashFlowDay, type CashFlowView } from "./client";
import { cashFlowCopy as text } from "./copy";
import styles from "./cash-flow.module.css";

// Tela do fluxo de caixa (M3-07): saldo previsto dia a dia nos próximos 30 dias (RF-FLX-01) e aviso
// do dia em que o saldo fica negativo (RF-FLX-02). As contas vêm prontas da API (M3-06).

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" });

/** "2026-12-26" → "sexta-feira, 26/12". */
function dayLabel(date: string): string {
  return `${weekday.format(new Date(`${date}T00:00:00Z`))}, ${brDate(date).slice(0, 5)}`;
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
    <div className={styles.tableWrap}>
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
  if (!flow) return <p className="muted">{text.loading}</p>;

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {flow.days.length === 0 ? (
        <p>{text.noAccounts}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          <Card title={text.summary} variant="hero">
            {flow.firstNegative ? (
              <div className={styles.alert} role="alert">
                <strong>
                  {text.negative(
                    dayLabel(flow.firstNegative),
                    daysBetween(flow.today, flow.firstNegative),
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
                  <Money cents={flow.opening} />
                </dd>
              </div>
              <div>
                <dt>{text.lowest(brDate(flow.lowest.date))}</dt>
                <dd>
                  {/* Sem vermelho aqui: no fundo azul do cartão não dá contraste. O aviso já diz. */}
                  <Money cents={flow.lowest.balance} />
                </dd>
              </div>
              <div>
                <dt>{text.end(brDate(flow.days[flow.days.length - 1]!.date))}</dt>
                <dd>
                  <Money cents={flow.days[flow.days.length - 1]!.balance} />
                </dd>
              </div>
            </dl>
          </Card>
          <Card title={text.chart} variant="full">
            <Chart flow={flow} />
            <details className={styles.details}>
              <summary>{text.details}</summary>
              <MovesTable days={flow.days} />
            </details>
          </Card>
        </div>
      )}
    </>
  );
}
