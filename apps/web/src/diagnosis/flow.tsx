"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Card } from "../components";
import { diagnosisClient } from "./client";
import { diagnosisCopy as text } from "./copy";
import { draftKey, emptyDraft, parseDraft, type Draft, type Goal, type Horizon } from "./draft";
import { MoneySteps } from "./money-steps";
import { Portrait } from "./portrait";

const todayInSaoPaulo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export function Diagnosis() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [notice, setNotice] = useState("");
  const [today] = useState(todayInSaoPaulo);
  const [client] = useState(() => diagnosisClient(today));
  const stepHeading = useRef<HTMLParagraphElement>(null);
  const focusOnChange = useRef(false);
  const step = draft?.step;

  useEffect(() => {
    try {
      setDraft(parseDraft(window.localStorage.getItem(draftKey)) ?? emptyDraft());
    } catch {
      setDraft(emptyDraft());
      setStorageError(true);
    }
  }, []);

  useEffect(() => {
    if (focusOnChange.current) stepHeading.current?.focus();
  }, [step]);

  const save = useCallback((next: Draft) => {
    focusOnChange.current = true;
    setDraft(next);
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, []);

  if (!draft) return null;

  function next(event: FormEvent<HTMLFormElement>, current: Draft) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (current.step === 1) {
      const value = form.get("goal");
      if (typeof value === "string" && Object.hasOwn(text.goals, value)) {
        save({ ...current, goal: value as Goal, step: 2 });
      }
    } else if (current.step === 2) {
      const value = form.get("horizon");
      if (typeof value === "string" && Object.hasOwn(text.horizons, value)) {
        save({ ...current, horizon: value as Horizon, step: 3 });
      }
    }
  }

  const titles = [
    text.goal,
    text.horizon,
    text.incomes,
    text.expenses,
    text.debts,
    text.review,
    text.done,
  ];
  const title = titles[draft.step - 1] ?? text.goal;
  const asksMoney = draft.step >= 3 && draft.step <= 6;
  return (
    <div className="guided-flow">
      <Card title={title}>
        <p ref={stepHeading} tabIndex={-1} className="muted">
          {draft.step === 7 ? text.done : text.step(draft.step)}
        </p>
        {draft.step < 7 && <p className="muted">{asksMoney ? text.moneyStorage : text.storage}</p>}
        {draft.step >= 3 && client.mock && <p className="muted">{text.preview}</p>}
        {storageError && <p role="alert">{text.storageError}</p>}
        {draft.step <= 2 && (
          <form key={draft.step} method="post" onSubmit={(event) => next(event, draft)}>
            {draft.step === 1 && (
              <fieldset>
                <legend>{text.goal}</legend>
                {Object.entries(text.goals).map(([value, label]) => (
                  <label key={value}>
                    <input
                      name="goal"
                      type="radio"
                      value={value}
                      checked={draft.goal === value}
                      onChange={() => save({ ...draft, goal: value as Goal })}
                      required
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            {draft.step === 2 && (
              <fieldset>
                <legend>{text.horizon}</legend>
                {Object.entries(text.horizons).map(([value, label]) => (
                  <label key={value}>
                    <input
                      name="horizon"
                      type="radio"
                      value={value}
                      checked={draft.horizon === value}
                      onChange={() => save({ ...draft, horizon: value as Horizon })}
                      required
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="guided-buttons">
              {draft.step === 2 && (
                <button type="button" onClick={() => save({ ...draft, step: 1 })}>
                  {text.back}
                </button>
              )}
              <button type="submit">{text.next}</button>
            </div>
          </form>
        )}
        {draft.step >= 6 && draft.goal && draft.horizon && (
          <ul className="rows">
            <li>
              {text.goal}
              <strong>{text.goals[draft.goal]}</strong>
            </li>
            <li>
              {text.horizon}
              <strong>{text.horizons[draft.horizon]}</strong>
            </li>
          </ul>
        )}
        {asksMoney && (
          <MoneySteps
            client={client}
            draft={draft}
            onDraft={save}
            onStorageError={() => setStorageError(true)}
            onSent={(next, message) => {
              setNotice(message);
              save(next);
            }}
          />
        )}
        {draft.step === 7 && draft.completedAt !== null && (
          <>
            <p role="status">
              {text.duration(Math.max(0, Math.floor((draft.completedAt - draft.startedAt) / 1000)))}
            </p>
            {notice && <p role="alert">{notice}</p>}
            <Portrait client={client} today={today} />
            <p className="muted">{text.restartHint}</p>
            <div className="guided-buttons">
              <button type="button" onClick={() => save(emptyDraft())}>
                {text.restart}
              </button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
