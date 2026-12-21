"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Card, Money } from "../components";
import { brDate, monthLabel, parseCents } from "../entries/money";
import {
  goalClient,
  type Contribution,
  type GoalChanges,
  type GoalView,
  type NewGoal,
} from "./client";
import { goalCopy as text } from "./copy";
import { GoalForm } from "./goal-form";
import styles from "./goal.module.css";

// Tela da meta (M4-10), primeira tela da aba Planejar: criar a meta (RF-MET-01), ver o progresso
// (RF-MET-02), registrar aportes (RF-MET-03) e o aviso quando o ritmo atrasa a data (RF-MET-04).
// As contas vêm prontas da API (motor, M4-08); a tela só mostra.

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

/** A frase do aviso de ritmo, pela situação que o motor devolve. */
function statusMessage(goal: GoalView): { message: string; late: boolean } {
  const { status, predictedMonth, monthsLate, monthlyPace } = goal.progress;
  if (status === "reached") return { message: text.status.reached, late: false };
  if (status === "noPace") return { message: text.status.noPace, late: false };
  if (status === "onTrack" && predictedMonth) {
    return { message: text.status.onTrack(monthLabel(predictedMonth)), late: false };
  }
  if (predictedMonth && monthsLate) {
    return { message: text.status.late(monthLabel(predictedMonth), monthsLate), late: true };
  }
  return { message: monthlyPace === 0 ? text.status.stopped : text.status.tooSlow, late: true };
}

/** Só o que mudou, para o PATCH. */
function changesFrom(goal: GoalView, input: NewGoal): GoalChanges {
  return {
    version: goal.version,
    ...(input.kind === goal.kind ? {} : { kind: input.kind }),
    ...(input.target === goal.target ? {} : { target: input.target }),
    ...(input.initial === goal.initial ? {} : { initial: input.initial }),
    ...(input.desiredMonth === goal.desiredMonth ? {} : { desiredMonth: input.desiredMonth }),
  };
}

function Progress({ goal }: { goal: GoalView }) {
  const { saved, remaining, progress, monthlyPace, predictedMonth } = goal.progress;
  const percent = Math.floor(progress / 100);
  const { message, late } = statusMessage(goal);
  return (
    <Card title={text.heading(text.kinds[goal.kind])} variant="full">
      <p className={styles.big}>{text.savedOf(brl(saved), brl(goal.target))}</p>
      <progress
        className={styles.bar}
        max={100}
        value={percent}
        aria-label={text.progressLabel}
        aria-valuetext={`${percent}%`}
      />
      <p className={styles.percent}>{percent}%</p>
      {late ? (
        <div className={styles.late}>
          <strong>{text.lateTitle}</strong>
          <p>{message}</p>
        </div>
      ) : (
        <p className={styles.message}>{message}</p>
      )}
      <ul className="rows">
        <li>
          <span>{text.remaining}</span>
          <Money cents={remaining} />
        </li>
        <li>
          <span>
            {text.pace}
            <br />
            <small className="muted">{text.paceHint}</small>
          </span>
          {monthlyPace === null ? <strong>{text.noPace}</strong> : <Money cents={monthlyPace} />}
        </li>
        <li>
          <span>{text.predicted}</span>
          <strong className={styles.month}>
            {predictedMonth ? monthLabel(predictedMonth) : text.noPrediction}
          </strong>
        </li>
        <li>
          <span>{text.desired}</span>
          <strong className={styles.month}>{monthLabel(goal.desiredMonth)}</strong>
        </li>
      </ul>
    </Card>
  );
}

/** `onChange` recebe a meta sempre que ela muda (null: sem meta), para o comparador refazer a conta. */
export function Goal({ onChange }: { onChange?: (goal: GoalView | null) => void } = {}) {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => goalClient(today), [today]);
  // undefined: carregando; null: ainda não tem meta.
  const [goal, setGoal] = useState<GoalView | null | undefined>(undefined);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [date, setDate] = useState<string>(today);
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  // A mesma chave numa nova tentativa do mesmo aporte: um clique duplo não lança duas vezes.
  const contributionKey = useRef<string | null>(null);

  const load = useCallback(async () => {
    const result = await client.get();
    if (!result.ok) return setError(result.message);
    if (result.value) {
      const list = await client.contributions();
      if (!list.ok) return setError(list.message);
      setContributions(list.value);
    } else {
      setContributions([]);
    }
    setError("");
    setGoal(result.value);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (goal !== undefined) onChange?.(goal);
  }, [goal, onChange]);

  async function retry() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function create(input: NewGoal): Promise<string | null> {
    setStatus("");
    setBusy(true);
    const result = await client.create(input);
    setBusy(false);
    if (!result.ok) return result.message;
    setGoal(result.value);
    setContributions([]);
    setStatus(text.created);
    return null;
  }

  async function save(input: NewGoal): Promise<string | null> {
    if (!goal) return null;
    setStatus("");
    const changes = changesFrom(goal, input);
    // Nada mudou: não precisa falar com a API.
    if (Object.keys(changes).length > 1) {
      setBusy(true);
      const result = await client.update(changes);
      setBusy(false);
      if (!result.ok) return result.message;
      setGoal(result.value);
    }
    setEditing(false);
    setStatus(text.saved);
    return null;
  }

  async function removeGoal() {
    setStatus("");
    setBusy(true);
    const result = await client.remove();
    setBusy(false);
    setConfirming(false);
    if (!result.ok) return setError(result.message);
    setGoal(null);
    setContributions([]);
    setStatus(text.goalRemoved);
  }

  async function contribute(event: FormEvent) {
    event.preventDefault();
    if (!goal) return;
    setStatus("");
    const cents = parseCents(amount);
    if (cents === null) return setFormError(text.badAmount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > goal.today) return setFormError(text.badDate);
    setFormError("");
    contributionKey.current ??= crypto.randomUUID();
    setBusy(true);
    const result = await client.contribute({ date, amount: cents }, contributionKey.current);
    setBusy(false);
    if (!result.ok) return setFormError(result.message);
    contributionKey.current = null;
    setGoal(result.value.goal);
    setContributions((items) =>
      [result.value.contribution, ...items].sort((a, b) => b.date.localeCompare(a.date)),
    );
    setAmount("");
    setStatus(text.contributed);
  }

  async function removeContribution(id: string) {
    setStatus("");
    setBusy(true);
    const result = await client.removeContribution(id);
    if (!result.ok) {
      setBusy(false);
      return setError(result.message);
    }
    // O progresso muda com o aporte apagado: a API faz a conta de novo.
    await load();
    setBusy(false);
    setStatus(text.removed);
  }

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <div className={styles.problem}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => void retry()}
          >
            {text.retry}
          </button>
        </div>
      )}
      {goal === undefined ? (
        !error && <p className="muted">{text.loading}</p>
      ) : goal === null ? (
        <Card title={text.empty} variant="full">
          <p className="muted">{text.emptyIntro}</p>
          <GoalForm today={today} busy={busy} onSubmit={create} />
        </Card>
      ) : (
        <div className={`grid ${styles.grid}`}>
          <Progress goal={goal} />
          <Card title={text.contribute}>
            <p className="muted">{text.separate}</p>
            <form className={styles.form} onSubmit={(event) => void contribute(event)} noValidate>
              <label htmlFor="goal-contribution-date">{text.date}</label>
              <input
                id="goal-contribution-date"
                type="date"
                max={goal.today}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              <label htmlFor="goal-contribution-amount">{text.amount}</label>
              <input
                id="goal-contribution-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="500,00"
                value={amount}
                onChange={(event) => {
                  setAmount(event.target.value);
                  contributionKey.current = null;
                }}
              />
              {formError && (
                <p className={styles.error} role="alert">
                  {formError}
                </p>
              )}
              <div className={styles.actions}>
                <button type="submit" className={styles.primary} disabled={busy}>
                  {busy ? text.contributing : text.contributeButton}
                </button>
              </div>
            </form>
          </Card>
          <Card title={text.history}>
            {contributions.length === 0 ? (
              <p>{text.noContributions}</p>
            ) : (
              <ul className={styles.contributions}>
                {contributions.map((item) => (
                  <li key={item.id}>
                    <span>{brDate(item.date)}</span>
                    <Money cents={item.amount} />
                    <button
                      type="button"
                      className={styles.small}
                      disabled={busy}
                      aria-label={text.removeContribution(brl(item.amount), brDate(item.date))}
                      onClick={() => void removeContribution(item.id)}
                    >
                      {text.remove}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={editing ? text.editHeading : text.manage} variant="full">
            {editing ? (
              <GoalForm
                today={today}
                goal={goal}
                busy={busy}
                onSubmit={save}
                onCancel={() => setEditing(false)}
              />
            ) : confirming ? (
              <div className={styles.confirm}>
                <p>{text.confirmRemove}</p>
                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.danger}
                    disabled={busy}
                    onClick={() => void removeGoal()}
                  >
                    {text.confirmRemoveButton}
                  </button>
                  <button
                    type="button"
                    className={styles.button}
                    disabled={busy}
                    onClick={() => setConfirming(false)}
                  >
                    {text.cancel}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => {
                    setStatus("");
                    setEditing(true);
                  }}
                >
                  {text.edit}
                </button>
                <button
                  type="button"
                  className={styles.button}
                  onClick={() => {
                    setStatus("");
                    setConfirming(true);
                  }}
                >
                  {text.removeGoal}
                </button>
              </div>
            )}
          </Card>
        </div>
      )}
      <p role="status" className={styles.status}>
        {status}
      </p>
    </>
  );
}
