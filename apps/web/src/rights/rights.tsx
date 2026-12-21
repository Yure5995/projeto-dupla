"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import {
  rightsClient,
  type DeletionView,
  type ExportFormat,
  type IdentityPurpose,
  type RightsClient,
} from "./client";
import { rightsCopy as text } from "./copy";
import styles from "./rights.module.css";

// Tela de direitos do titular (M7-12, RNF-SEG-36): cópia dos dados, correção, retirar aceite e
// apagar a conta. Exportar e apagar pedem um código novo no e-mail da conta (rotas do M7-11).
// "Quem recebeu meus dados" e revogar o envio a parceiro ficam na tela da M4-13, com link daqui.

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function Rights() {
  const client = useMemo(() => rightsClient(), []);
  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div className="grid">
        <Card title={text.deadlineHeading} variant="full">
          <p>{text.deadline}</p>
        </Card>
        <ExportCard client={client} />
        <Card title={text.correctHeading}>
          <p className="muted">{text.correctIntro}</p>
          <Link className="auth-link" href="/perfil">
            {text.correctProfile}
          </Link>
        </Card>
        <Card title={text.revokeHeading}>
          <p className="muted">{text.revokeIntro}</p>
          <p className="muted">{text.partnersIntro}</p>
          <Link className="auth-link" href="/encaminhamentos">
            {text.partnersOpen}
          </Link>
        </Card>
        <DeletionCard client={client} />
      </div>
      <Link className="auth-link" href="/mais">
        {text.back}
      </Link>
    </>
  );
}

/**
 * Pede o código e mostra o campo para digitá-lo. `onCode` recebe o código e devolve uma frase de erro
 * (ou nada, quando deu certo); depois de dar certo o código está gasto e o passo volta ao começo.
 */
function IdentityStep({
  client,
  purpose,
  id,
  action,
  busyLabel,
  danger,
  onCode,
}: {
  client: RightsClient;
  purpose: IdentityPurpose;
  id: string;
  action: string;
  busyLabel: string;
  danger?: boolean;
  onCode: (code: string) => Promise<string | null>;
}) {
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"send" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function send() {
    setError("");
    setNotice("");
    setBusy("send");
    const result = await client.requestCode(purpose);
    setBusy(null);
    if (!result.ok) return setError(result.message);
    setSent(true);
    setCode("");
    setNotice(text.codeSent);
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy("confirm");
    const problem = await onCode(code);
    setBusy(null);
    if (problem) return setError(problem);
    setSent(false);
    setCode("");
    setNotice("");
  }

  const errorId = `${id}-error`;
  return (
    <div className={styles.step}>
      {error && (
        <p id={errorId} className={styles.error} role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {!sent ? (
        <>
          <small className="muted">{text.identityHint}</small>
          <button
            type="button"
            className={styles.button}
            disabled={busy !== null}
            onClick={() => void send()}
          >
            {busy === "send" ? text.sending : text.sendCode}
          </button>
        </>
      ) : (
        <form className={styles.form} onSubmit={(event) => void confirm(event)}>
          <label htmlFor={`${id}-code`}>{text.code}</label>
          <input
            id={`${id}-code`}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            value={code}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          />
          <button
            type="submit"
            className={danger ? styles.danger : styles.primary}
            disabled={busy !== null}
          >
            {busy === "confirm" ? busyLabel : action}
          </button>
          <button
            type="button"
            className={styles.link}
            disabled={busy !== null}
            onClick={() => void send()}
          >
            {busy === "send" ? text.sending : text.resend}
          </button>
        </form>
      )}
    </div>
  );
}

function ExportCard({ client }: { client: RightsClient }) {
  const [format, setFormat] = useState<ExportFormat>("json");
  const [status, setStatus] = useState("");

  async function exportWith(code: string) {
    setStatus("");
    const result = await client.exportData(code, format);
    if (!result.ok) return result.message;
    const url = URL.createObjectURL(result.value.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.value.fileName;
    link.click();
    URL.revokeObjectURL(url);
    setStatus(text.downloaded(result.value.fileName));
    return null;
  }

  return (
    <Card title={text.exportHeading}>
      <p className="muted">{text.exportIntro}</p>
      <fieldset className={styles.formats}>
        <legend>{text.format}</legend>
        {(["json", "csv"] as const).map((value) => (
          <label key={value}>
            <input
              type="radio"
              name="export-format"
              value={value}
              checked={format === value}
              onChange={() => setFormat(value)}
            />
            {text[value]}
          </label>
        ))}
      </fieldset>
      <IdentityStep
        client={client}
        purpose="data_export"
        id="export"
        action={text.download}
        busyLabel={text.downloading}
        onCode={exportWith}
      />
      <p role="status">{status}</p>
    </Card>
  );
}

function DeletionCard({ client }: { client: RightsClient }) {
  const [deletion, setDeletion] = useState<DeletionView | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.deletion();
    if (!result.ok) return setError(result.message);
    setError("");
    setDeletion(result.value);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirmWith(code: string) {
    setStatus("");
    const result = await client.confirmDeletion(code);
    if (!result.ok) return result.message;
    setDeletion({ status: "scheduled", effectiveAt: result.value.effectiveAt });
    return null;
  }

  async function cancel() {
    setError("");
    setBusy(true);
    const result = await client.cancelDeletion();
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setDeletion({ status: "none", effectiveAt: null });
    setStatus(text.cancelled);
  }

  return (
    <Card title={text.deleteHeading}>
      {error && (
        <div className={styles.step}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => void load()}
          >
            {text.retry}
          </button>
        </div>
      )}
      {deletion === null ? (
        !error && <p className="muted">{text.loading}</p>
      ) : deletion.status === "scheduled" && deletion.effectiveAt ? (
        <div className={styles.step}>
          <p className={styles.warning}>{text.scheduled(when(deletion.effectiveAt))}</p>
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => void cancel()}
          >
            {busy ? text.cancelling : text.cancel}
          </button>
        </div>
      ) : (
        <>
          <p className="muted">{text.deleteIntro}</p>
          <IdentityStep
            client={client}
            purpose="account_deletion"
            id="deletion"
            action={text.deleteConfirm}
            busyLabel={text.deleting}
            danger
            onCode={confirmWith}
          />
        </>
      )}
      <p role="status">{status}</p>
    </Card>
  );
}
