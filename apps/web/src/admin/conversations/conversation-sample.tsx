"use client";

import { useMemo, useState } from "react";
import styles from "../admin.module.css";
import { useAdmin } from "../admin-panel";
import { sampleClient, type SampleConversation, type SampleMessage } from "./client";
import { sampleCopy as text, sourceLabels } from "./copy";

/**
 * Amostra de conversas da IA (M7-09, RF-ADM-05). Só sorteia quando a pessoa pede: abrir a tela não mostra nem
 * registra nada.
 */
export function ConversationSample() {
  const { closedBy } = useAdmin();
  const client = useMemo(() => sampleClient(), []);
  const [items, setItems] = useState<SampleConversation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function draw() {
    setBusy(true);
    setError("");
    const result = await client.draw();
    setBusy(false);
    if (result.ok) setItems(result.items);
    else if (!closedBy(result)) setError(result.message);
  }

  return (
    <>
      <h1>{text.title}</h1>
      <p className="muted">{text.intro}</p>
      <p className="muted">{text.limits}</p>
      <p className="muted">{text.audit}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.button} disabled={busy} onClick={() => void draw()}>
          {busy ? text.busy : items ? text.again : text.draw}
        </button>
      </div>
      {error && (
        <p className="card-error" role="alert">
          {error}
        </p>
      )}
      <p className="muted" role="status">
        {items && !busy && !error && (items.length === 0 ? text.empty : text.count(items.length))}
      </p>
      {items && items.length > 0 && (
        <ol className={styles.list} aria-label={text.title}>
          {items.map(({ messages }, index) => (
            <li key={index} className={styles.item}>
              <h2 className={styles.itemTitle}>{text.conversation(index + 1)}</h2>
              {messages.map((message, position) => (
                <Message key={position} message={message} />
              ))}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function Message({ message }: { message: SampleMessage }) {
  const mine = message.role === "user";
  return (
    <div className={styles.message}>
      <strong>{mine ? text.user : text.assistant}</strong>
      <p className={styles.messageText}>{message.text}</p>
      {!mine && (
        <p className="muted">
          {message.sources.length === 0
            ? text.noSources
            : `${text.sources} ${message.sources.map((name) => sourceLabels[name] ?? name).join(", ")}.`}
        </p>
      )}
    </div>
  );
}
