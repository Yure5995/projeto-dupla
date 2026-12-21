"use client";

import { useEffect, useState } from "react";
import type { AuthResult } from "../auth/client";
import styles from "./admin.module.css";
import { useAdmin } from "./admin-panel";
import { adminCopy } from "./copy";

const text = adminCopy.reveal;

/** Tempo até esconder de novo sozinho. */
const HIDE_AFTER_MS = 60_000;

/**
 * Dado pessoal mascarado, com "Mostrar" (RNF-SEG-40). `reveal` chama a rota da API que grava na auditoria e só
 * depois devolve o dado. Se der erro, continua mascarado.
 */
export function MaskedValue({
  label,
  masked,
  reveal,
}: {
  label: string;
  masked: string;
  reveal: () => Promise<AuthResult<{ value: string }>>;
}) {
  const { closedBy } = useAdmin();
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (value === null) return;
    const timer = setTimeout(() => setValue(null), HIDE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [value]);

  async function toggle() {
    setError("");
    if (value !== null) return setValue(null);
    setBusy(true);
    const result = await reveal();
    setBusy(false);
    if (result.ok) setValue(result.value);
    else if (!closedBy(result)) setError(result.message);
  }

  return (
    <span className={styles.masked}>
      <span aria-live="polite">{value ?? masked}</span>
      <button
        type="button"
        className={styles.button}
        disabled={busy}
        aria-label={
          busy ? undefined : value === null ? text.showLabel(label) : text.hideLabel(label)
        }
        onClick={() => void toggle()}
      >
        {busy ? text.busy : value === null ? text.show : text.hide}
      </button>
      {error && (
        <span className="card-error" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
