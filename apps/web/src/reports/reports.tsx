"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Card, Money } from "../components";
import type { CategoryOption } from "../entries/client";
import { addMonths, brDate, monthLabel } from "../entries/money";
import {
  noFilters,
  reportsClient,
  type CategoryRef,
  type FilterOptions,
  type MonthTotalsView,
  type ReportFilters,
  type ReportView,
} from "./client";
import { reportsCopy as text } from "./copy";
import styles from "./reports.module.css";

// Tela de relatórios (M3-25): gastos por categoria (RF-REL-01), entradas e saídas dos últimos 12 meses
// (RF-REL-02), o mês contra a média dos anteriores (RF-REL-03) e os maiores gastos (RF-REL-04), com
// filtros por período, conta, cartão, categoria e tag (RF-REL-06). As contas vêm prontas da API (M3-24).

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

const percentFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** Pontos-base em porcentagem: 3850 → "38,5%". */
const percent = (basisPoints: number) => `${percentFormat.format(basisPoints / 100)}%`;

/** Variação com sinal: 1250 → "+12,5%", -500 → "−5%". */
const change = (basisPoints: number) =>
  `${basisPoints > 0 ? "+" : basisPoints < 0 ? "−" : ""}${percent(Math.abs(basisPoints))}`;

const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

/** "2026-12" → "dez". */
const monthShort = (month: string) =>
  shortMonth.format(new Date(`${month}-01T00:00:00Z`)).replace(".", "");

const categoryName = (ref: CategoryRef) => ref.name ?? text.noCategory;

type FilterKey = keyof ReportFilters;

function count(filters: ReportFilters): number {
  return Object.values(filters).filter((ids) => ids.length > 0).length;
}

/** Um filtro por vez em cada lista (a API aceita vários; a tela começa simples). */
function FilterSelect({
  id,
  label,
  all,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  all: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{all}</option>
        {children}
      </select>
    </div>
  );
}

function CategoryOptions({ categories }: { categories: CategoryOption[] }) {
  const visible = categories.filter((category) => !category.hidden);
  const group = (kind: CategoryOption["kind"], label: string) => {
    const items = visible.filter((category) => category.kind === kind);
    if (items.length === 0) return null;
    return (
      <optgroup label={label}>
        {items.flatMap((category) => [
          <option key={category.id} value={category.id}>
            {category.name}
          </option>,
          ...category.children
            .filter((child) => !child.hidden)
            .map((child) => (
              <option key={child.id} value={child.id}>
                {`${category.name} › ${child.name}`}
              </option>
            )),
        ])}
      </optgroup>
    );
  };
  return (
    <>
      {group("expense", text.expenseCategories)}
      {group("income", text.incomeCategories)}
    </>
  );
}

function Filters({
  options,
  filters,
  onChange,
}: {
  options: FilterOptions;
  filters: ReportFilters;
  onChange: (filters: ReportFilters) => void;
}) {
  const set = (key: FilterKey) => (value: string) =>
    onChange({ ...filters, [key]: value ? [value] : [] });
  const applied = count(filters);
  return (
    <section className={styles.filters} aria-labelledby="filtros-relatorios">
      <h2 id="filtros-relatorios">{text.filters}</h2>
      <div className={styles.fields}>
        <FilterSelect
          id="filtro-conta"
          label={text.account}
          all={text.allAccounts}
          value={filters.accountIds[0] ?? ""}
          onChange={set("accountIds")}
        >
          {options.accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.archived ? text.archivedAccount(account.name) : account.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          id="filtro-cartao"
          label={text.card}
          all={text.allCards}
          value={filters.cardIds[0] ?? ""}
          onChange={set("cardIds")}
        >
          {options.cards.map((card) => (
            <option key={card.id} value={card.id}>
              {card.archived ? text.archivedCard(card.name) : card.name}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          id="filtro-categoria"
          label={text.category}
          all={text.allCategories}
          value={filters.categoryIds[0] ?? ""}
          onChange={set("categoryIds")}
        >
          <CategoryOptions categories={options.categories} />
        </FilterSelect>
        <FilterSelect
          id="filtro-tag"
          label={text.tag}
          all={text.allTags}
          value={filters.tagIds[0] ?? ""}
          onChange={set("tagIds")}
        >
          {options.tags.map((tag) => (
            <option key={tag.id} value={tag.id}>
              {tag.name}
            </option>
          ))}
        </FilterSelect>
      </div>
      <div className={styles.filterFoot}>
        <p role="status" className="muted">
          {applied > 0 ? text.filtered(applied) : ""}
          {filters.accountIds.length > 0 && filters.cardIds.length > 0
            ? ` ${text.accountAndCard}`
            : ""}
        </p>
        {applied > 0 && (
          <button type="button" className={styles.button} onClick={() => onChange(noFilters)}>
            {text.clear}
          </button>
        )}
      </div>
    </section>
  );
}

function ByCategory({ report }: { report: ReportView }) {
  const { categories, total } = report.byCategory;
  if (categories.length === 0) return <p>{text.noSpending}</p>;
  return (
    <>
      <p className={styles.total}>{text.totalSpent(brl(total))}</p>
      <ul className={styles.shares}>
        {categories.map((category) => {
          const name = categoryName(category);
          return (
            <li key={category.categoryId ?? "sem-categoria"}>
              <div className={styles.shareHead}>
                <span>{name}</span>
                <span>
                  <Money cents={category.amount} />{" "}
                  <span className="muted">{percent(category.share)}</span>
                </span>
              </div>
              <div
                className={styles.track}
                role="img"
                aria-label={text.share(name, brl(category.amount), percent(category.share))}
              >
                <div className={styles.fill} style={{ width: `${category.share / 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Tabela que rola para o lado no celular: recebe foco, para rolar pelo teclado (RNF-QUA-08). */
function ScrollTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.tableWrap} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

// Medidas do gráfico de 12 meses, em unidades do viewBox. O SVG estica na largura do cartão.
const W = 640;
const H = 200;
const TOP = 8;

function Last12Chart({ months }: { months: MonthTotalsView[] }) {
  const stripes = useId();
  const high = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
  const slot = W / months.length;
  const bar = Math.max(2, slot * 0.34);
  const y = (cents: number) => TOP + (1 - cents / high) * (H - TOP);
  const income = months.reduce((sum, m) => sum + m.income, 0);
  const expense = months.reduce((sum, m) => sum + m.expense, 0);
  const summary = text.last12Summary(
    monthLabel(months[0]!.month),
    monthLabel(months[months.length - 1]!.month),
    brl(income),
    brl(expense),
  );
  return (
    <>
      <ul className={styles.legend} aria-hidden="true">
        <li>
          <span className={`${styles.swatch} ${styles.incomeSwatch}`} /> {text.income}
        </li>
        <li>
          <span className={`${styles.swatch} ${styles.expenseSwatch}`} /> {text.expense}
        </li>
      </ul>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        preserveAspectRatio="none"
      >
        {/* Saídas listradas: dá para separar das entradas sem depender da cor. */}
        <defs>
          <pattern
            id={stripes}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect className={styles.stripe} width="3" height="6" />
          </pattern>
        </defs>
        {months.map((m, i) => {
          const left = i * slot + (slot - bar * 2 - 2) / 2;
          return (
            <g key={m.month}>
              <rect
                className={styles.incomeBar}
                x={left}
                y={y(m.income)}
                width={bar}
                height={Math.max(m.income > 0 ? 1 : 0, H - y(m.income))}
                rx={2}
              >
                <title>{`${monthLabel(m.month)}: ${text.income} ${brl(m.income)}`}</title>
              </rect>
              <rect
                className={styles.expenseBar}
                fill={`url(#${stripes})`}
                x={left + bar + 2}
                y={y(m.expense)}
                width={bar}
                height={Math.max(m.expense > 0 ? 1 : 0, H - y(m.expense))}
                rx={2}
              >
                <title>{`${monthLabel(m.month)}: ${text.expense} ${brl(m.expense)}`}</title>
              </rect>
            </g>
          );
        })}
        <line className={styles.base} x1={0} x2={W} y1={H} y2={H} />
      </svg>
      {/* Meses em HTML, fora do SVG: o SVG estica na largura e deformaria o texto no celular. */}
      <ol className={styles.axis} aria-hidden="true">
        {months.map((m) => (
          <li key={m.month}>{monthShort(m.month)}</li>
        ))}
      </ol>
      <details className={styles.details}>
        <summary>{text.details}</summary>
        <ScrollTable label={text.monthsTable}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{text.month}</th>
                <th scope="col">{text.income}</th>
                <th scope="col">{text.expense}</th>
                <th scope="col">{text.surplus}</th>
              </tr>
            </thead>
            <tbody>
              {[...months].reverse().map((m) => (
                <tr key={m.month} className={m.surplus < 0 ? styles.negativeRow : undefined}>
                  <th scope="row">{monthLabel(m.month)}</th>
                  <td>{brl(m.income)}</td>
                  <td>{brl(m.expense)}</td>
                  <td>{brl(m.surplus)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </details>
    </>
  );
}

function Comparison({ report }: { report: ReportView }) {
  const { categories, monthsUsed } = report.comparison;
  return (
    <>
      <p className="muted">{text.comparisonHint(monthsUsed)}</p>
      {categories.length === 0 ? (
        <p>{text.noComparison}</p>
      ) : (
        <ScrollTable label={text.comparisonTable}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{text.category}</th>
                <th scope="col">{text.current}</th>
                <th scope="col">{text.average}</th>
                <th scope="col">{text.difference}</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.categoryId ?? "sem-categoria"}>
                  <th scope="row">{categoryName(c)}</th>
                  <td>{brl(c.current)}</td>
                  <td>{brl(c.average)}</td>
                  <td className={c.difference > 0 ? styles.more : undefined}>
                    {c.difference > 0 ? "+" : ""}
                    {brl(c.difference)}{" "}
                    <span className={styles.change}>
                      ({c.change === null ? text.newCategory : change(c.change)})
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </>
  );
}

function Biggest({ report }: { report: ReportView }) {
  if (report.biggest.length === 0) return <p>{text.noBiggest}</p>;
  return (
    <ol className={styles.biggest}>
      {report.biggest.map((b) => (
        <li key={b.entryId}>
          <div className={styles.biggestRow}>
            <div className={styles.biggestText}>
              <strong>{b.description ?? text.noDescription}</strong>
              <small className="muted">
                {brDate(b.date)} · {b.categories.map(categoryName).join(", ")}
              </small>
            </div>
            <Money cents={b.amount} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Reports() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => reportsClient(today), [today]);
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [filters, setFilters] = useState<ReportFilters>(noFilters);
  const [options, setOptions] = useState<FilterOptions | null>(null);
  const [report, setReport] = useState<ReportView | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void client.options().then((result) => {
      if (result.ok) setOptions(result.value);
      else setError(result.message);
    });
  }, [client, attempt]);

  useEffect(() => {
    let live = true;
    void client.get(month, filters).then((result) => {
      if (!live) return;
      if (result.ok) {
        setReport(result.value);
        setError("");
      } else setError(result.message);
    });
    return () => {
      live = false;
    };
  }, [client, month, filters, attempt]);

  const retry = useCallback(() => {
    setError("");
    setAttempt((n) => n + 1);
  }, []);

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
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
          disabled={month >= current}
        >
          {text.nextMonth} <span aria-hidden="true">→</span>
        </button>
      </nav>
      {options && <Filters options={options} filters={filters} onChange={setFilters} />}
      {error && (
        <div className={styles.errorBox}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button type="button" className={styles.button} onClick={retry}>
            {text.retry}
          </button>
        </div>
      )}
      {!report ? (
        !error && <p className="muted">{text.loading}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          <Card title={text.byCategory}>
            <ByCategory report={report} />
          </Card>
          <Card title={text.biggest}>
            <Biggest report={report} />
          </Card>
          <Card title={text.last12} variant="full">
            <Last12Chart months={report.last12Months} />
          </Card>
          <Card title={text.comparison} variant="full">
            <Comparison report={report} />
          </Card>
        </div>
      )}
    </>
  );
}
