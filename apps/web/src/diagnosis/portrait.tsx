"use client";

import { formatBRL, monthRange, monthSummary, occurrencesBetween } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema, type Entry } from "@rumo/tipos";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MoneyList } from "../components";
import type { Result } from "../entries/client";
import { addMonths, monthLabel } from "../entries/money";
import type { RecurrenceView } from "../recurrences/client";
import type { DebtsView, DiagnosisClient, OwedView } from "./client";
import { diagnosisCopy as text } from "./copy";
import styles from "./diagnosis.module.css";

// Retrato do mês no fim do diagnóstico (RF-DIA-07). Lê da API o que ficou cadastrado e usa as contas do motor
// (`occurrencesBetween` e `monthSummary`, as mesmas do Início). É o mês que vem, inteiro: as contas
// recorrentes do diagnóstico começam na próxima data, então o mês atual ficaria pela metade. "Deve" é o
// número do próprio Início (M2-26), para os dois nunca mostrarem valores diferentes.

/** As contas recorrentes como lançamentos do mês. "Deve" não sai daqui, vem do Início. */
function entriesOf(recurrences: RecurrenceView[], month: string): Entry[] {
  const { from, to } = monthRange(month);
  return recurrences.flatMap((item) =>
    occurrencesBetween(
      {
        frequency: item.frequency,
        interval: item.interval,
        startDate: civilDateSchema.parse(item.startDate),
        ...(item.endDate ? { endDate: civilDateSchema.parse(item.endDate) } : {}),
        ...(item.count ? { count: item.count } : {}),
      },
      from,
      to,
    ).map((date) => ({
      kind: item.kind,
      date,
      paid: true,
      movements: [
        {
          accountId: item.accountId,
          amount: moneyCentsSchema.parse(item.kind === "income" ? item.amount : -item.amount),
        },
      ],
    })),
  );
}

export function Portrait({ client, today }: { client: DiagnosisClient; today: string }) {
  const [data, setData] = useState<Result<[RecurrenceView[], DebtsView, OwedView]> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([client.recurrences(), client.debts(), client.owed()]).then(
      ([recurrences, debts, owed]) => {
        if (!active) return;
        if (!recurrences.ok) setData(recurrences);
        else if (!debts.ok) setData(debts);
        else if (!owed.ok) setData(owed);
        else setData({ ok: true, value: [recurrences.value, debts.value, owed.value] });
      },
    );
    return () => {
      active = false;
    };
  }, [client, attempt]);

  if (!data) return <p aria-live="polite">{text.loading}</p>;
  if (!data.ok)
    return (
      <>
        <p role="alert">{data.message}</p>
        <div className="guided-buttons">
          <button
            type="button"
            onClick={() => {
              setData(null);
              setAttempt((value) => value + 1);
            }}
          >
            {text.retry}
          </button>
        </div>
      </>
    );

  const [recurrences, { totalMonthlyPayment }, { owed, debtsWithoutBalance }] = data.value;
  const month = addMonths(today.slice(0, 7), 1);
  const summary = monthSummary(entriesOf(recurrences, month), month);
  // Só dívidas sem saldo informado: zero seria mentira.
  const owesUnknown = owed === 0 && debtsWithoutBalance > 0;

  return (
    <section className={styles.section}>
      <h3>{text.portrait(monthLabel(month))}</h3>
      <p className="muted">{text.portraitHint}</p>
      <MoneyList
        entries={[
          { label: text.enters, cents: summary.income, positive: true },
          { label: text.leaves, cents: summary.expense },
          { label: text.remains, cents: summary.surplus },
          ...(owesUnknown ? [] : [{ label: text.owes, cents: owed }]),
        ]}
      />
      {owesUnknown && (
        <p>
          {text.owes}: <strong>{text.owesUnknown}</strong>
        </p>
      )}
      {debtsWithoutBalance > 0 && <p>{text.unknownDebts(debtsWithoutBalance)}</p>}
      {totalMonthlyPayment > 0 && (
        <p>{text.payments(formatBRL(moneyCentsSchema.parse(totalMonthlyPayment)))}</p>
      )}
      <div className={styles.links}>
        <Link className="auth-link" href="/recorrentes">
          {text.viewRecurrences}
        </Link>
        <Link className="auth-link" href="/dividas">
          {text.viewDebts}
        </Link>
      </div>
    </section>
  );
}
