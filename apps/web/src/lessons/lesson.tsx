"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SignInPrompt, useSignedOut } from "../auth/session-boundary";
import { Card } from "../components";
import { lessonsClient } from "./client";
import { lessonCopy, type LessonKey } from "./copy";
import { lessonAudio, lessonText } from "./lesson-routes";
import { lessonScreenCopy as text } from "./screen-copy";
import styles from "./lessons.module.css";

// Uma lição (M6-03, RF-EDU-01): o áudio ao lado do texto, que é a transcrição dele, e o botão de
// marcar como concluída (M6-04). O áudio só toca quando a pessoa aperta: nada de tocar sozinho.

export function Lesson({ lesson }: { lesson: LessonKey }) {
  const content = lessonText(lesson);
  const client = useMemo(() => lessonsClient(), []);
  const [completedAt, setCompletedAt] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState("");
  const signedOut = useSignedOut();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.list();
    if (!result.ok) return setError(result.message || text.failed);
    setError("");
    setCompletedAt(result.value.items.find((item) => item.lesson === lesson)?.completedAt ?? null);
  }, [client, lesson]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reload() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function toggle() {
    setBusy(true);
    setError("");
    setStatus("");
    if (completedAt) {
      const result = await client.uncomplete(lesson);
      setBusy(false);
      if (!result.ok) return setError(result.message || text.saveFailed);
      setCompletedAt(null);
      setStatus(text.markedNotDone);
    } else {
      const result = await client.complete(lesson);
      setBusy(false);
      if (!result.ok) return setError(result.message || text.saveFailed);
      setCompletedAt(result.value.completedAt);
      setStatus(result.value.completedAt ? text.markedDone : text.markedNotDone);
    }
  }

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div className="grid">
        <Card title={text.audioHeading}>
          <AudioPlayer src={lessonAudio[lesson]} title={content.title} />
        </Card>
        <Card title={text.textHeading}>
          <div className={styles.text}>
            {content.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            <p className="muted">{lessonCopy.examplesNote}</p>
          </div>
          {signedOut && <SignInPrompt />}
          {!signedOut && error && (
            <div className={styles.problem}>
              <p className={styles.error} role="alert">
                {error}
              </p>
              {completedAt === undefined && (
                <button
                  type="button"
                  className={styles.button}
                  disabled={busy}
                  onClick={() => void reload()}
                >
                  {text.retry}
                </button>
              )}
            </div>
          )}
          {completedAt === undefined ? (
            !error && <p className="muted">{text.loading}</p>
          ) : (
            <>
              <p className={completedAt ? `${styles.state} ${styles.stateDone}` : styles.state}>
                {completedAt ? text.done : text.notDone}
              </p>
              <button
                type="button"
                className={completedAt ? styles.button : styles.primary}
                disabled={busy}
                onClick={() => void toggle()}
              >
                {completedAt ? text.markNotDone : text.markDone}
              </button>
            </>
          )}
          <p role="status">{status}</p>
        </Card>
      </div>
      <Link className="auth-link" href="/licoes">
        {text.back}
      </Link>
    </>
  );
}

/** Controles do próprio navegador (tocar, pausar, avançar), que já funcionam por teclado e leitor de tela. */
function AudioPlayer({ src, title }: { src: string | null; title: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);

  if (!src) return <p className="muted">{text.audioMissing}</p>;

  return (
    <div className={styles.player}>
      {failed && (
        <p className={styles.error} role="alert">
          {text.audioError}
        </p>
      )}
      <audio
        ref={audio}
        src={src}
        controls
        preload="none"
        aria-label={text.audioLabel(title)}
        onError={() => setFailed(true)}
        onPlay={(event) => {
          event.currentTarget.playbackRate = speed;
        }}
      />
      <label htmlFor="lesson-speed">{text.speed}</label>
      <select
        id="lesson-speed"
        value={speed}
        onChange={(event) => setSpeed(Number(event.target.value))}
      >
        {text.speeds.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </div>
  );
}
