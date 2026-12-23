"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SignInPrompt, useSignedOut } from "../auth/session-boundary";
import { Card } from "../components";
import { lessonsClient, type LessonProgress } from "./client";
import { lessonKeys } from "./copy";
import { lessonSlugs, lessonText } from "./lesson-routes";
import { lessonScreenCopy as text } from "./screen-copy";
import styles from "./lessons.module.css";

// Lista das lições (M6-03, RF-EDU-01): as 5, na ordem, com o que a pessoa já concluiu (M6-04).

export function LessonList() {
  const client = useMemo(() => lessonsClient(), []);
  const [items, setItems] = useState<LessonProgress[] | null>(null);
  const [error, setError] = useState("");
  const signedOut = useSignedOut();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.list();
    if (!result.ok) return setError(result.message || text.failed);
    setError("");
    setItems(result.value.items);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reload() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  const doneAt = new Map(items?.map((item) => [item.lesson, item.completedAt]) ?? []);
  const doneCount = lessonKeys.filter((key) => doneAt.get(key)).length;

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <Card title={text.heading} variant="full">
        <p className="muted">{text.intro}</p>
        {signedOut && <SignInPrompt />}
        {!signedOut && error && (
          <div className={styles.problem}>
            <p className={styles.error} role="alert">
              {error}
            </p>
            <button
              type="button"
              className={styles.button}
              disabled={busy}
              onClick={() => void reload()}
            >
              {text.retry}
            </button>
          </div>
        )}
        {items === null && !error && <p className="muted">{text.loading}</p>}
        {items !== null && <p>{text.progress(doneCount, lessonKeys.length)}</p>}
        <ol className={styles.list} aria-label={text.listLabel}>
          {lessonKeys.map((key) => {
            const lesson = lessonText(key);
            const done = Boolean(doneAt.get(key));
            const stateId = `lesson-state-${key}`;
            return (
              <li key={key} className={styles.item}>
                <Link
                  href={`/licoes/${lessonSlugs[key]}`}
                  aria-describedby={items === null ? undefined : stateId}
                >
                  {lesson.title}
                </Link>
                <span className="muted">{lesson.summary}</span>
                {items !== null && (
                  <span
                    id={stateId}
                    className={done ? `${styles.state} ${styles.stateDone}` : styles.state}
                  >
                    {done ? text.done : text.notDone}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </Card>
      <Link className="auth-link" href="/planejar">
        {text.backToPlan}
      </Link>
    </>
  );
}
