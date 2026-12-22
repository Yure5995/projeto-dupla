"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import {
  remindersClient,
  type ReminderChannel,
  type RemindersClient,
  type RemindersView,
  type ReminderView,
} from "./client";
import { reminderCopy as text } from "./copy";
import styles from "./reminders.module.css";

// Tela de lembretes (M6-05, RF-LEM-03): ligar ou desligar, canal e horário de cada lembrete.
// Mostra também quando o último envio de um lembrete falhou (M6-06).

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** "18/12 às 14:00", no horário de Brasília. */
function failureTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")}/${part("month")} às ${part("hour")}:${part("minute")}`;
}

export function Reminders() {
  const client = useMemo(() => remindersClient(), []);
  const [view, setView] = useState<RemindersView | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.list();
    if (!result.ok) return setError(result.message);
    setError("");
    setView(result.value);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reload() {
    setBusy(true);
    setStatus("");
    await load();
    setBusy(false);
  }

  const saved = useCallback((item: ReminderView) => {
    setError("");
    setView((current) =>
      current
        ? { ...current, items: current.items.map((old) => (old.kind === item.kind ? item : old)) }
        : current,
    );
    setStatus(text.saved(text.kinds[item.kind].title));
  }, []);

  const failed = useCallback((message: string) => {
    setStatus("");
    setError(message);
  }, []);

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
            onClick={() => void reload()}
          >
            {view ? text.reload : text.retry}
          </button>
        </div>
      )}
      {view === null ? (
        !error && <p className="muted">{text.loading}</p>
      ) : (
        <>
          <p className="muted">{text.intro}</p>
          <div className="grid">
            {view.items.map((item) => (
              <ReminderForm
                // A versão na chave refaz o formulário com o que a API devolveu.
                key={`${item.kind}-${item.version}`}
                item={item}
                channels={view.channels}
                client={client}
                onSaved={saved}
                onFailed={failed}
              />
            ))}
          </div>
        </>
      )}
      <p role="status">{status}</p>
      <Link className="auth-link" href="/mais">
        {text.back}
      </Link>
    </>
  );
}

function ReminderForm({
  item,
  channels,
  client,
  onSaved,
  onFailed,
}: {
  item: ReminderView;
  channels: ReminderChannel[];
  client: RemindersClient;
  onSaved: (item: ReminderView) => void;
  onFailed: (message: string) => void;
}) {
  const kindText = text.kinds[item.kind];
  const id = `reminder-${item.kind}`;
  const [enabled, setEnabled] = useState(item.enabled);
  const [channel, setChannel] = useState<ReminderChannel>(item.channel);
  const [hour, setHour] = useState(item.hour);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const changes = {
      ...(enabled === item.enabled ? {} : { enabled }),
      ...(channel === item.channel ? {} : { channel }),
      ...(hour === item.hour ? {} : { hour }),
    };
    // Nada mudou: não precisa falar com a API.
    if (Object.keys(changes).length === 0) return onSaved(item);
    setBusy(true);
    const result = await client.update(item.kind, { version: item.version, ...changes });
    setBusy(false);
    if (!result.ok) return onFailed(result.message);
    onSaved(result.value);
  }

  return (
    <Card title={kindText.title}>
      <form className={styles.form} onSubmit={(event) => void submit(event)}>
        <p className="muted">{kindText.description}</p>
        {item.lastFailureAt && (
          <p className={styles.error}>{text.failure(failureTime(item.lastFailureAt))}</p>
        )}
        <label className={styles.check} htmlFor={`${id}-enabled`}>
          <input
            type="checkbox"
            id={`${id}-enabled`}
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
          />
          {text.enabled}
        </label>
        <label htmlFor={`${id}-channel`}>{text.channel}</label>
        <select
          id={`${id}-channel`}
          value={channel}
          aria-describedby={channels.length === 1 ? `${id}-channel-hint` : undefined}
          onChange={(event) => setChannel(event.target.value as ReminderChannel)}
        >
          {channels.map((option) => (
            <option key={option} value={option}>
              {text.channels[option]}
            </option>
          ))}
        </select>
        {channels.length === 1 && (
          <small id={`${id}-channel-hint`} className="muted">
            {text.channelHint}
          </small>
        )}
        <label htmlFor={`${id}-hour`}>{text.hour}</label>
        <select
          id={`${id}-hour`}
          value={hour}
          aria-describedby={`${id}-hour-hint`}
          onChange={(event) => setHour(Number(event.target.value))}
        >
          {HOURS.map((option) => (
            <option key={option} value={option}>
              {text.hourLabel(option)}
            </option>
          ))}
        </select>
        <small id={`${id}-hour-hint`} className="muted">
          {text.hourHint}
        </small>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.save}
        </button>
      </form>
    </Card>
  );
}
