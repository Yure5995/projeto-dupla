"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, Money } from "../components";
import { premiumClient, type PremiumPlanId, type PremiumView } from "./client";
import { premiumCopy as text } from "./copy";
import styles from "./premium.module.css";

// Teste do Premium (M6-11, RF-PRE-01): mostra os três planos da D-19, registra qual a pessoa quer e agradece.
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

  async function want(plan: PremiumPlanId) {
    setError("");
    setBusy(true);
    const result = await client.registerInterest(plan);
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
          <p>{text.intro}</p>
          <ul className={styles.plans}>
            {view.plans.map(({ id, priceCents }) => (
              <li key={id} className={styles.plan}>
                <h3>{text.plans[id].name}</h3>
                <p className={styles.price}>
                  <Money cents={priceCents} /> {text.perMonth}
                </p>
                <p>{text.plans[id].description}</p>
                {!view.interestedThisMonth && (
                  <button
                    type="button"
                    className={styles.button}
                    disabled={busy}
                    onClick={() => void want(id)}
                  >
                    {text.plans[id].button}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="muted">{text.notice}</p>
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
        {busy && view !== null ? text.sending : view?.interestedThisMonth ? text.thanks : ""}
      </p>
    </Card>
  );
}
