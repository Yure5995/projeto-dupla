"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import type { CategoryOption } from "../entries/client";
import { addMonths, centsToInput, monthLabel } from "../entries/money";
import { budgetClient, type BudgetCategory, type BudgetView } from "./client";
import { budgetCopy as text } from "./copy";
import { BudgetForm, draftFrom, type Draft } from "./budget-form";
import styles from "./budget.module.css";

// Tela de orçamento (M3-04): quanto ainda pode gastar no mês e por dia (RF-ORC-01), limites por
// categoria com barra de progresso e aviso aos 80% e 100% (RF-ORC-03), copiar o mês anterior
// (RF-ORC-04) e aceitar a sugestão pela média (RF-ORC-05). As contas vêm prontas da API.

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

function LimitRow({ category }: { category: BudgetCategory }) {
  const percent = Math.floor(category.used / 100);
  const warning =
    category.level === "exceeded" && category.remaining === 0
      ? text.levels.full
      : text.levels[category.level];
  return (
    <li className={styles[category.level]}>
      <div className={styles.rowHead}>
        <strong>{category.name}</strong>
        <span>{text.spentOf(brl(category.spent), brl(category.limit))}</span>
      </div>
      <progress
        className={styles.bar}
        max={100}
        value={Math.min(percent, 100)}
        aria-label={text.usedLabel(category.name)}
        aria-valuetext={`${percent}%`}
      />
      <small>
        {percent}% ·{" "}
        {category.remaining > 0
          ? text.left(brl(category.remaining))
          : category.remaining === 0
            ? text.full
            : text.over(brl(-category.remaining))}
        {warning && <strong className={styles.warning}> · {warning}</strong>}
      </small>
    </li>
  );
}

export function Budget() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => budgetClient(today), [today]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [budget, setBudget] = useState<BudgetView | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void client.categories().then((result) => {
      if (result.ok) setCategories(result.value);
      else setError(result.message);
    });
  }, [client]);

  const load = useCallback(async () => {
    const result = await client.get(month);
    if (!result.ok) return setError(result.message);
    setBudget(result.value);
  }, [client, month]);

  useEffect(() => {
    void load();
  }, [load]);

  function changeMonth(delta: number) {
    setDraft(null);
    setStatus("");
    setError("");
    setBudget(null);
    setMonth(addMonths(month, delta));
  }

  async function copyPrevious() {
    setBusy(true);
    const result = await client.copyPrevious(month);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    setBudget(result.value);
    setStatus(text.copied);
  }

  async function suggest() {
    if (!budget) return;
    setBusy(true);
    const result = await client.suggestion(month);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    const base = draft ?? draftFrom(budget);
    setError("");
    setDraft({
      ...base,
      limits: {
        ...base.limits,
        ...Object.fromEntries(
          result.value.categories.map((c) => [c.categoryId, centsToInput(c.amount)]),
        ),
      },
    });
    setStatus(text.suggested(result.value.monthsUsed));
  }

  const free = budget?.free;

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <nav className={styles.months} aria-label={monthLabel(month)}>
        <button type="button" className={styles.button} onClick={() => changeMonth(-1)}>
          <span aria-hidden="true">←</span> {text.previousMonth}
        </button>
        <strong aria-live="polite">{monthLabel(month)}</strong>
        <button type="button" className={styles.button} onClick={() => changeMonth(1)}>
          {text.nextMonth} <span aria-hidden="true">→</span>
        </button>
      </nav>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>
      {!budget || !free ? (
        <p className="muted">{text.loading}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          <Card title={text.free} variant="hero">
            <dl className={styles.free}>
              <div>
                <dt>{text.freeMonth}</dt>
                <dd>
                  <Money cents={free.free} />
                </dd>
              </div>
              <div>
                <dt>{text.perDay(free.daysLeft)}</dt>
                <dd>
                  <Money cents={free.perDay} />
                </dd>
              </div>
            </dl>
            {free.free < 0 && <p className={styles.heroAlert}>{text.negative}</p>}
            <ul className="rows">
              <li>
                <span>{text.income}</span>
                <Money cents={free.income} />
              </li>
              <li>
                <span>{text.committed}</span>
                <Money cents={-free.committed} />
              </li>
              <li>
                <span>{text.reserve}</span>
                <Money cents={-free.reserve} />
              </li>
            </ul>
          </Card>
          <Card title={draft ? text.form : text.limits} variant="full">
            {draft ? (
              <>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={busy}
                    onClick={() => void suggest()}
                  >
                    {text.suggest}
                  </button>
                </div>
                <BudgetForm
                  key={JSON.stringify(draft)}
                  client={client}
                  month={month}
                  budget={budget}
                  categories={categories}
                  initial={draft}
                  onSaved={(saved) => {
                    setBudget(saved);
                    setDraft(null);
                    setStatus(text.saved);
                  }}
                  onCancel={() => setDraft(null)}
                />
              </>
            ) : (
              <>
                {!budget.exists ? (
                  <p>{text.noBudget}</p>
                ) : budget.categories.length === 0 ? (
                  <p>{text.noLimits}</p>
                ) : (
                  <ul className={styles.limits}>
                    {budget.categories.map((category) => (
                      <LimitRow key={category.categoryId} category={category} />
                    ))}
                  </ul>
                )}
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => {
                      setStatus("");
                      setDraft(draftFrom(budget));
                    }}
                  >
                    {text.edit}
                  </button>
                  {!budget.exists && (
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy}
                      onClick={() => void copyPrevious()}
                    >
                      {text.copy}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.button}
                    disabled={busy}
                    onClick={() => void suggest()}
                  >
                    {text.suggest}
                  </button>
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
