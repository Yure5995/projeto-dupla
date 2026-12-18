"use client";

import { useEffect, useState } from "react";
import { call, type Result } from "../entries/client";
import { debtCopy as text } from "./copy";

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
        <p role="alert">{result.message}</p>
        <button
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
  if (overview.debts.length === 0) return <p>{text.empty}</p>;

  return (
    <>
      <dl>
        <dt>{text.income}</dt>
        <dd>{money(overview.monthlyIncome)}</dd>
        <dt>{text.total}</dt>
        <dd>{money(overview.totalMonthlyPayment)}</dd>
        {overview.totalIncomeShare !== null && (
          <>
            <dt>{text.share}</dt>
            <dd>{rate(overview.totalIncomeShare)}</dd>
          </>
        )}
      </dl>
      {overview.totalIncomeShare === null && <p>{text.noIncome}</p>}
      <ul className="rows">
        {overview.debts.map((debt) => (
          <li key={debt.id}>
            <h2>{debt.description ?? text.kinds[debt.kind]}</h2>
            {debt.id === overview.mostExpensiveKnownDebtId && (
              <p>
                <strong>{text.highest}</strong>
              </p>
            )}
            <dl>
              <dt>{text.payment}</dt>
              <dd>{money(debt.monthlyPayment)}</dd>
              <dt>{text.installments}</dt>
              <dd>{debt.remainingInstallments}</dd>
              <dt>{text.rate}</dt>
              <dd>{rate(debt.monthlyRate)}</dd>
              <dt>{text.interest}</dt>
              <dd>{money(debt.estimatedMonthlyInterest)}</dd>
              {debt.incomeShare !== null && (
                <>
                  <dt>{text.share}</dt>
                  <dd>{rate(debt.incomeShare)}</dd>
                </>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
