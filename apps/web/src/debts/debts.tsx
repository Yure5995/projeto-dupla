"use client";

import { useEffect, useState } from "react";
import { Card } from "../components";
import { call, type Result } from "../entries/client";
import { debtCopy as text } from "./copy";
import styles from "./debts.module.css";

interface Debt {
  id: string;
  kind: keyof typeof text.kinds;
  description: string | null;
  monthlyPayment: number;
  remainingInstallments: number;
  monthlyRate: number | null;
  estimatedMonthlyInterest: number | null;
  incomeShare: number | null;
}

interface Overview {
  debts: Debt[];
  monthlyIncome: number;
  totalMonthlyPayment: number;
  totalIncomeShare: number | null;
  mostExpensiveKnownDebtId: string | null;
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
const money = (cents: number | null) =>
  cents === null ? text.unknown : currency.format(cents / 100);
const rate = (points: number | null) =>
  points === null ? text.unknown : percent.format(points / 10_000);

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Quanto da renda do mês vai para a parcela. Passando de 100%, a barra fica cheia e o número diz quanto. */
function Share({ points, label }: { points: number; label: string }) {
  return (
    <div className={styles.share}>
      <div className={styles.shareHead}>
        <span>{text.share}</span>
        <strong>{rate(points)}</strong>
      </div>
      <progress
        className={styles.bar}
        max={10_000}
        value={Math.min(points, 10_000)}
        aria-label={label}
        aria-valuetext={rate(points)}
      />
    </div>
  );
}

export function Debts() {
  const [result, setResult] = useState<Result<Overview> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void call<Overview>("GET", "/debts").then((response) => {
      if (active) setResult(response);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  if (!result) return <p role="status">{text.loading}</p>;
  if (!result.ok)
    return (
      <>
        <p className="card-error" role="alert">
          {result.message}
        </p>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            setResult(null);
            setAttempt((value) => value + 1);
          }}
        >
          {text.retry}
        </button>
      </>
    );
  const overview = result.value;
  if (overview.debts.length === 0)
    return (
      <Card title={text.emptyTitle}>
        <p>{text.empty}</p>
      </Card>
    );

  return (
    <div className={styles.list}>
      <Card title={text.summary}>
        <dl className={styles.facts}>
          <Fact name={text.total} value={money(overview.totalMonthlyPayment)} />
          <Fact name={text.income} value={money(overview.monthlyIncome)} />
        </dl>
        {overview.totalIncomeShare === null ? (
          <p>{text.noIncome}</p>
        ) : (
          <Share points={overview.totalIncomeShare} label={text.totalShareLabel} />
        )}
      </Card>
      <ul className={styles.list}>
        {overview.debts.map((debt) => {
          const name = debt.description ?? text.kinds[debt.kind];
          return (
            <li key={debt.id} className="card">
              <h2>{name}</h2>
              {debt.id === overview.mostExpensiveKnownDebtId && (
                <p className={styles.highest}>{text.highest}</p>
              )}
              <dl className={styles.facts}>
                <Fact name={text.payment} value={money(debt.monthlyPayment)} />
                <Fact name={text.installments} value={String(debt.remainingInstallments)} />
                <Fact name={text.rate} value={rate(debt.monthlyRate)} />
                <Fact name={text.interest} value={money(debt.estimatedMonthlyInterest)} />
              </dl>
              {debt.incomeShare !== null && (
                <Share points={debt.incomeShare} label={text.shareLabel(name)} />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
