"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Card } from "../components";
import { diagnosisCopy as text } from "./copy";
import { draftKey, emptyDraft, parseDraft, type Draft, type Goal, type Horizon } from "./draft";

export function Diagnosis() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [storageError, setStorageError] = useState(false);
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

  function save(next: Draft) {
    focusOnChange.current = true;
    setDraft(next);
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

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
    } else if (current.step === 3) {
      save({ ...current, completedAt: current.completedAt ?? Date.now(), step: 4 });
    }
  }

  const title = [text.goal, text.horizon, text.review, text.done][draft.step - 1] ?? text.goal;
  return (
    <div className="guided-flow">
      <Card title={title}>
        <p ref={stepHeading} tabIndex={-1} className="muted">
          {draft.step === 4 ? text.done : text.step(draft.step)}
        </p>
        <p className="muted">{text.storage}</p>
        {storageError && <p role="alert">{text.storageError}</p>}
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
          {draft.step >= 3 && draft.goal && draft.horizon && (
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
          {draft.step === 4 && draft.completedAt !== null && (
            <p role="status">
              {text.duration(Math.max(0, Math.floor((draft.completedAt - draft.startedAt) / 1000)))}
            </p>
          )}
          <div className="guided-buttons">
            {draft.step > 1 && draft.step <= 3 && (
              <button
                type="button"
                onClick={() => save({ ...draft, step: draft.step === 3 ? 2 : 1 })}
              >
                {text.back}
              </button>
            )}
            {draft.step <= 3 && (
              <button type="submit">{draft.step === 3 ? text.finish : text.next}</button>
            )}
            {draft.step === 4 && (
              <>
                <button type="button" onClick={() => save({ ...draft, step: 1 })}>
                  {text.edit}
                </button>
                <button type="button" onClick={() => save(emptyDraft())}>
                  {text.restart}
                </button>
              </>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
