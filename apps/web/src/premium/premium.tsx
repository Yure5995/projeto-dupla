"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import { premiumClient, type PremiumView } from "./client";
import { premiumCopy as text } from "./copy";
import styles from "./premium.module.css";

// Teste do Premium (M6-11, RF-PRE-01): mostra o preço, registra o interesse e agradece.
// Sem pedir cartão, sem checkout e sem cobrança.

export function PremiumCard() {
  const client = useMemo(() => premiumClient(), []);
  const [view, setView] = useState<PremiumView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.get();
    if (!result.ok) return setError(result.message);
    setError("");
    setView(result.value);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function retry() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function want() {
    setError("");
    setBusy(true);
    const result = await client.registerInterest();
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setView(result.value);
  }

  return (
    <Card title={text.title}>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {view === null ? (
        !error && <p className="muted">{text.loading}</p>
      ) : (
        <>
          <p className={styles.price}>
            <Money cents={view.priceCents} /> {text.perMonth}
          </p>
          <p>{text.promise}</p>
          <ul className={styles.benefits}>
            {text.benefits.map((benefit) => (
              <li key={benefit}>{benefit}</li>
            ))}
          </ul>
          <p className="muted">{text.notice}</p>
          {!view.interestedThisMonth && (
            <button
              type="button"
              className={styles.button}
              disabled={busy}
              onClick={() => void want()}
            >
              {busy ? text.sending : text.button}
            </button>
          )}
        </>
      )}
      {error && (
        <>
          <p className={styles.error} role="alert">
            {error}
          </p>
          {view === null && (
            <button
              type="button"
              className={`${styles.button} ${styles.secondary}`}
              disabled={busy}
              onClick={() => void retry()}
            >
              {text.retry}
            </button>
          )}
        </>
      )}
      <p role="status" className={styles.thanks}>
        {view?.interestedThisMonth ? text.thanks : ""}
      </p>
    </Card>
  );
}
