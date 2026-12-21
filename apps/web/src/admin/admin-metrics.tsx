"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { brDate } from "../entries/money";
import { useAdmin } from "./admin-panel";
import styles from "./admin.module.css";
import { adminCopy } from "./copy";
import type { MetricsReport, Rate } from "./metrics-data";

// Tela de métricas do painel (M7-06, RF-ADM-02): cada métrica da seção 8 com a meta da D-16, o período e o número,
// num gráfico e numa tabela. A tabela é a alternativa em texto do gráfico; o gráfico também tem um resumo falado.

const text = adminCopy.metrics;
type ItemKey = keyof typeof text.items;

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const count = new Intl.NumberFormat("pt-BR");
const monthName = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const generated = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** Um período de uma métrica, pronto para a tela. */
interface Point {
  key: string;
  /** "Semana de 14/12/2026" ou "dezembro de 2026". */
  period: string;
  /** Rótulo curto do eixo: "14/12" ou "12/2026". */
  short: string;
  rate: number | null;
  count: number;
  base: number;
  target: number;
  /** `false` quando o número ainda pode subir (turma nova ou mês corrente). */
  final: boolean;
}

const cohortPeriod = (cohort: string) => text.cohort(brDate(cohort));
const monthPeriod = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));

function point(
  key: string,
  period: string,
  short: string,
  rate: Rate,
  base: number,
  final: boolean,
) {
  return {
    key,
    period,
    short,
    rate: rate.rate,
    count: rate.count,
    base,
    target: rate.target,
    final,
  };
}

/** As métricas da seção 8, do período mais antigo para o mais novo (a API manda do mais novo para o mais antigo). */
function series(report: MetricsReport): {
  cohort: [ItemKey, Point[]][];
  month: [ItemKey, Point[]][];
} {
  const cohorts = [...report.cohorts].reverse();
  const months = [...report.months].reverse();
  const byCohort = (key: "diagnosisIn7Days" | "activeInWeek4" | "pathChange"): Point[] =>
    cohorts.map((c) => {
      const rate = c[key];
      const base = key === "pathChange" ? c.pathChange.planners : c.signups;
      // A mudança de caminho não tem `final` na API: sem essa informação, a tela não diz "até agora".
      const final = "final" in rate ? rate.final : true;
      return point(
        c.cohort,
        cohortPeriod(c.cohort),
        brDate(c.cohort).slice(0, 5),
        rate,
        base,
        final,
      );
    });
  const byMonth = (key: "premiumClicks" | "contractsPerPlan" | "contractsPerActive"): Point[] =>
    months.map((m) => {
      const base = key === "contractsPerPlan" ? m.contractsPerPlan.plans : m.active;
      const short = `${m.month.slice(5)}/${m.month.slice(0, 4)}`;
      return point(m.month, monthPeriod(m.month), short, m[key], base, m.final);
    });
  return {
    cohort: [
      ["diagnosisIn7Days", byCohort("diagnosisIn7Days")],
      ["activeInWeek4", byCohort("activeInWeek4")],
      ["pathChange", byCohort("pathChange")],
    ],
    month: [
      ["premiumClicks", byMonth("premiumClicks")],
      ["contractsPerPlan", byMonth("contractsPerPlan")],
      ["contractsPerActive", byMonth("contractsPerActive")],
    ],
  };
}

function statusOf(p: Point, minPeople: number): string {
  if (p.rate === null) return text.statusFew(minPeople);
  if (p.rate >= p.target) return p.final ? text.statusMet : text.statusMetSoFar;
  return p.final ? text.statusBelow : text.statusBelowSoFar;
}

// Medidas do gráfico, em unidades do viewBox. O SVG estica na largura do cartão.
const W = 640;
const H = 180;
const TOP = 10;

function Chart({ name, points, minPeople }: { name: string; points: Point[]; minPeople: number }) {
  const target = points[0]!.target;
  // A meta fica sempre visível, com folga em cima.
  const high = Math.max(target * 1.6, ...points.map((p) => p.rate ?? 0));
  const y = (rate: number) => TOP + (1 - rate / high) * (H - TOP);
  const slot = W / points.length;
  const bar = Math.max(4, slot * 0.6);
  const last = [...points].reverse().find((p) => p.rate !== null);
  const summary = text.chartSummary(
    name,
    points[0]!.period.toLowerCase(),
    points[points.length - 1]!.period.toLowerCase(),
    percent.format(target),
    last
      ? text.lastRate(
          percent.format(last.rate!),
          last.period.toLowerCase(),
          statusOf(last, minPeople),
        )
      : text.noLastRate(minPeople),
  );
  const edges = points.length > 1 ? [points[0]!, points[points.length - 1]!] : [points[0]!];

  return (
    <>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        preserveAspectRatio="none"
      >
        {points.map((p, i) =>
          p.rate === null ? null : (
            <rect
              key={p.key}
              className={`${p.rate >= p.target ? styles.metBar : styles.belowBar} ${p.final ? "" : styles.partialBar}`}
              x={i * slot + (slot - bar) / 2}
              y={y(p.rate)}
              width={bar}
              height={Math.max(1, H - y(p.rate))}
              rx={2}
            >
              <title>{`${p.period}: ${percent.format(p.rate)}`}</title>
            </rect>
          ),
        )}
        <line className={styles.targetLine} x1={0} x2={W} y1={y(target)} y2={y(target)} />
        <line className={styles.baseLine} x1={0} x2={W} y1={H} y2={H} />
      </svg>
      {/* Datas em HTML, fora do SVG: o SVG estica na largura e deformaria o texto no celular. */}
      <div className={styles.axis} aria-hidden="true">
        {edges.map((p, i) => (
          <span key={p.key} className={i === 0 ? styles.axisStart : styles.axisEnd}>
            {p.short}
          </span>
        ))}
      </div>
    </>
  );
}

function MetricTable({
  item,
  points,
  minPeople,
}: {
  item: ItemKey;
  points: Point[];
  minPeople: number;
}) {
  return (
    <div className={styles.metricsTableWrap}>
      <table className={styles.metricsTable}>
        <thead>
          <tr>
            <th scope="col">{text.period}</th>
            <th scope="col">{text.rate}</th>
            <th scope="col">{text.count}</th>
            <th scope="col">{`${text.base} (${text.items[item].base})`}</th>
            <th scope="col">{text.status}</th>
          </tr>
        </thead>
        <tbody>
          {[...points].reverse().map((p) => (
            <tr key={p.key}>
              <th scope="row">{p.period}</th>
              <td>{p.rate === null ? text.noRate : percent.format(p.rate)}</td>
              <td>{count.format(p.count)}</td>
              <td>{count.format(p.base)}</td>
              <td>{statusOf(p, minPeople)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Metric({
  item,
  points,
  minPeople,
}: {
  item: ItemKey;
  points: Point[];
  minPeople: number;
}) {
  const { name, of } = text.items[item];
  const titleId = useId();
  if (points.length === 0) return null;
  return (
    <article className={`card ${styles.metric}`} aria-labelledby={titleId}>
      <h3 id={titleId}>{name}</h3>
      <p className={styles.target}>{text.target(percent.format(points[0]!.target), of)}</p>
      <Chart name={name} points={points} minPeople={minPeople} />
      <p className="muted">{text.targetLine}</p>
      <MetricTable item={item} points={points} minPeople={minPeople} />
    </article>
  );
}

function Leads({ report }: { report: MetricsReport }) {
  const t = text.leads;
  if (report.months.length === 0) return null;
  return (
    <article className={`card ${styles.metric}`} aria-labelledby="metricas-encaminhamentos">
      <h3 id="metricas-encaminhamentos">{t.title}</h3>
      <div className={styles.metricsTableWrap}>
        <table className={styles.metricsTable}>
          <thead>
            <tr>
              <th scope="col">{t.month}</th>
              <th scope="col">{t.active}</th>
              <th scope="col">{t.sent}</th>
              <th scope="col">{t.contracts}</th>
            </tr>
          </thead>
          <tbody>
            {report.months.map((m) => (
              <tr key={m.month}>
                <th scope="row">
                  {monthPeriod(m.month)}
                  {m.final ? "" : ` ${t.partial}`}
                </th>
                <td>{count.format(m.active)}</td>
                <td>{count.format(m.leadsSent)}</td>
                <td>{count.format(m.contracts)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: number;
  options: number[];
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className={styles.choice}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AdminMetrics() {
  const { client, closedBy } = useAdmin();
  const [cohorts, setCohorts] = useState(8);
  const [months, setMonths] = useState(6);
  const [report, setReport] = useState<MetricsReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await client.metrics({ cohorts, months });
    setLoading(false);
    if (result.ok) {
      setReport(result.report);
      setError("");
    } else if (!closedBy(result)) setError(result.message);
  }, [client, closedBy, cohorts, months]);

  useEffect(() => {
    void load();
  }, [load]);

  const all = report && series(report);

  return (
    <>
      <h1>{text.title}</h1>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div className={styles.choices}>
        <Choice
          label={text.cohortsLabel}
          value={cohorts}
          options={text.cohortOptions}
          onChange={setCohorts}
        />
        <Choice
          label={text.monthsLabel}
          value={months}
          options={text.monthOptions}
          onChange={setMonths}
        />
      </div>
      {error && (
        <>
          <p className="card-error" role="alert">
            {error}
          </p>
          <button type="button" className={styles.button} onClick={() => void load()}>
            {adminCopy.retry}
          </button>
        </>
      )}
      {loading && !report && <p className="muted">{adminCopy.loading}</p>}
      {report && all && (
        <div aria-busy={loading}>
          <p className="muted">
            {text.intro(report.minPeople)}{" "}
            {text.updated(generated.format(new Date(report.generatedAt)))}
          </p>
          <section className={styles.metrics} aria-labelledby="metricas-turma">
            <h2 id="metricas-turma">{text.byCohort}</h2>
            {report.cohorts.length === 0 && <p>{text.empty}</p>}
            {all.cohort.map(([item, points]) => (
              <Metric key={item} item={item} points={points} minPeople={report.minPeople} />
            ))}
          </section>
          <section className={styles.metrics} aria-labelledby="metricas-mes">
            <h2 id="metricas-mes">{text.byMonth}</h2>
            {report.months.length === 0 && <p>{text.empty}</p>}
            {all.month.map(([item, points]) => (
              <Metric key={item} item={item} points={points} minPeople={report.minPeople} />
            ))}
            <Leads report={report} />
          </section>
        </div>
      )}
    </>
  );
}
