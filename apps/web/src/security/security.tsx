"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import { clearDiagnosisDraft } from "../diagnosis/draft";
import { securityClient, type DeviceView, type EmailChangeView } from "./client";
import { securityCopy as text } from "./copy";
import styles from "./security.module.css";

// Tela de segurança (M2-19, RF-CON-03, RNF-SEG-18 e 19): aparelhos conectados, sair de um ou de todos,
// trocar o e-mail com os dois códigos e cancelar a troca. A API é a do M0-08 e do M0-10.

const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Códigos que mandam pedir códigos novos (contrato, seção 3). */
const askAgainCodes = new Set(["code_expired", "too_many_attempts"]);

type Loaded<T> =
  { state: "loading" } | { state: "error"; message: string } | { state: "ok"; value: T };

export function Security() {
  const client = useMemo(() => securityClient(), []);
  const [devices, setDevices] = useState<Loaded<DeviceView[]>>({ state: "loading" });
  const [change, setChange] = useState<Loaded<EmailChangeView | null>>({ state: "loading" });
  const [signedOut, setSignedOut] = useState<"" | "here" | "all">("");
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState("");
  const [deviceError, setDeviceError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [status, setStatus] = useState("");

  const [newEmail, setNewEmail] = useState("");
  const [oldCode, setOldCode] = useState("");
  const [newCode, setNewCode] = useState("");

  const loadDevices = useCallback(async () => {
    const result = await client.devices();
    setDevices(
      result.ok
        ? { state: "ok", value: result.value }
        : { state: "error", message: result.message },
    );
  }, [client]);

  const loadChange = useCallback(async () => {
    const result = await client.emailChange();
    setChange(
      result.ok
        ? { state: "ok", value: result.value }
        : { state: "error", message: result.message },
    );
  }, [client]);

  useEffect(() => {
    void loadDevices();
    void loadChange();
  }, [loadDevices, loadChange]);

  async function reloadAll() {
    setDevices({ state: "loading" });
    setChange({ state: "loading" });
    await Promise.all([loadDevices(), loadChange()]);
  }

  function leave(scope: "here" | "all") {
    clearDiagnosisDraft();
    setSignedOut(scope);
    setStatus(scope === "all" ? text.devices.signedOutAll : text.devices.signedOutHere);
  }

  async function signOutDevice(device: DeviceView) {
    setBusy(device.id);
    setDeviceError("");
    setStatus("");
    const result = await client.signOutDevice(device.id);
    setBusy("");
    if (!result.ok) {
      setDeviceError(result.message);
      if (result.code === "not_found") await loadDevices();
      return;
    }
    if (device.current) return leave("here");
    setDevices((old) =>
      old.state === "ok"
        ? { state: "ok", value: old.value.filter((d) => d.id !== device.id) }
        : old,
    );
    setStatus(text.devices.signedOutOne(device.device));
  }

  async function signOutAll() {
    setBusy("all");
    setDeviceError("");
    setStatus("");
    const result = await client.signOutAll();
    setBusy("");
    setConfirmAll(false);
    if (!result.ok) return setDeviceError(result.message);
    leave("all");
  }

  async function requestCodes(event?: FormEvent, email = newEmail) {
    event?.preventDefault();
    setBusy("request");
    setEmailError("");
    setStatus("");
    const result = await client.requestEmailChange(email.trim());
    setBusy("");
    if (!result.ok) {
      setEmailError(result.message);
      if (result.code === "email_change_pending") await loadChange();
      return;
    }
    setOldCode("");
    setNewCode("");
    setChange({
      state: "ok",
      value: { newEmail: email.trim(), status: "awaiting_codes", effectiveAt: null },
    });
    setStatus(text.email.codesSent(email.trim()));
  }

  async function confirmCodes(event: FormEvent, pending: EmailChangeView) {
    event.preventDefault();
    setBusy("confirm");
    setEmailError("");
    setStatus("");
    const result = await client.confirmEmailChange(oldCode.trim(), newCode.trim());
    setBusy("");
    if (!result.ok) {
      setEmailError(result.message);
      if (askAgainCodes.has(result.code)) {
        // Volta para "pedir códigos", já com o e-mail novo preenchido.
        setNewEmail(pending.newEmail);
        setChange({ state: "ok", value: null });
      } else if (result.code === "not_found") {
        await loadChange();
      }
      return;
    }
    setOldCode("");
    setNewCode("");
    setChange({
      state: "ok",
      value: { ...pending, status: "scheduled", effectiveAt: result.value.effectiveAt },
    });
    setStatus(text.email.confirmed);
  }

  async function cancelChange() {
    setBusy("cancel");
    setEmailError("");
    setStatus("");
    const result = await client.cancelEmailChange();
    setBusy("");
    if (!result.ok) {
      setEmailError(result.message);
      if (result.code === "not_found") await loadChange();
      return;
    }
    setOldCode("");
    setNewCode("");
    setChange({ state: "ok", value: null });
    setStatus(text.email.cancelled);
  }

  if (signedOut) {
    return (
      <>
        <p role="status">{status}</p>
        <Link className="auth-link" href="/entrar">
          {text.devices.signInAgain}
        </Link>
      </>
    );
  }

  const loadError =
    devices.state === "error" ? devices.message : change.state === "error" ? change.message : "";
  const loading = devices.state === "loading" || change.state === "loading";

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {loadError && (
        <div className={styles.problem}>
          <p className={styles.error} role="alert">
            {loadError}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.button} onClick={() => void reloadAll()}>
              {text.retry}
            </button>
            <Link className="auth-link" href="/entrar">
              {text.signIn}
            </Link>
          </div>
        </div>
      )}
      {loading && !loadError && <p className="muted">{text.loading}</p>}

      <div className="grid">
        {devices.state === "ok" && (
          <Card title={text.devices.heading} variant="full">
            <p className="muted">{text.devices.intro}</p>
            {devices.value.length === 0 ? (
              <p>{text.devices.empty}</p>
            ) : (
              <ul className={styles.devices}>
                {devices.value.map((device) => (
                  <li key={device.id} className={styles.device}>
                    <div>
                      <strong>{device.device}</strong>
                      {device.current && (
                        <span className={styles.badge}>{text.devices.current}</span>
                      )}
                      <p className="muted">
                        {text.devices.lastUsed(when(device.lastUsedAt))}
                        <br />
                        {text.devices.since(when(device.createdAt))}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy !== ""}
                      aria-label={
                        device.current
                          ? text.devices.signOutHere
                          : text.devices.signOutLabel(device.device)
                      }
                      onClick={() => void signOutDevice(device)}
                    >
                      {busy === device.id
                        ? text.devices.signingOut
                        : device.current
                          ? text.devices.signOutHere
                          : text.devices.signOut}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {deviceError && (
              <p className={styles.error} role="alert">
                {deviceError}
              </p>
            )}
            {devices.value.length > 0 &&
              (confirmAll ? (
                <div className={styles.confirm}>
                  <p>{text.devices.confirmAll}</p>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.danger}
                      disabled={busy !== ""}
                      onClick={() => void signOutAll()}
                    >
                      {busy === "all" ? text.devices.signingOut : text.devices.confirmAllYes}
                    </button>
                    <button
                      type="button"
                      className={styles.button}
                      disabled={busy !== ""}
                      onClick={() => setConfirmAll(false)}
                    >
                      {text.devices.cancel}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className={styles.danger}
                  disabled={busy !== ""}
                  onClick={() => setConfirmAll(true)}
                >
                  {text.devices.signOutAll}
                </button>
              ))}
          </Card>
        )}

        {change.state === "ok" && (
          <Card title={text.email.heading} variant="full">
            <p className="muted">{text.email.intro}</p>
            {change.value === null && (
              <form className={styles.form} onSubmit={(event) => void requestCodes(event)}>
                <label htmlFor="security-new-email">{text.email.newEmail}</label>
                <input
                  id="security-new-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={text.email.placeholder}
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                />
                <button type="submit" className={styles.primary} disabled={busy !== ""}>
                  {busy === "request" ? text.email.sending : text.email.request}
                </button>
              </form>
            )}

            {change.value?.status === "awaiting_codes" && (
              <EmailCodes
                pending={change.value}
                busy={busy}
                oldCode={oldCode}
                newCode={newCode}
                onOldCode={setOldCode}
                onNewCode={setNewCode}
                onConfirm={(event, pending) => void confirmCodes(event, pending)}
                onResend={(pending) => void requestCodes(undefined, pending.newEmail)}
                onCancel={() => void cancelChange()}
              />
            )}

            {change.value?.status === "scheduled" && (
              <div className={styles.form}>
                <p>
                  <strong>
                    {text.email.scheduled(
                      change.value.newEmail,
                      change.value.effectiveAt ? when(change.value.effectiveAt) : "",
                    )}
                  </strong>
                </p>
                <p className="muted">{text.email.scheduledHint}</p>
                <button
                  type="button"
                  className={styles.danger}
                  disabled={busy !== ""}
                  onClick={() => void cancelChange()}
                >
                  {busy === "cancel" ? text.email.cancelling : text.email.cancel}
                </button>
              </div>
            )}

            {emailError && (
              <p className={styles.error} role="alert">
                {emailError}
              </p>
            )}
            <p className="muted">{text.email.lostOldEmail}</p>
          </Card>
        )}
      </div>

      <p role="status">{status}</p>
      <Link className="auth-link" href="/mais">
        {text.back}
      </Link>
    </>
  );
}

function EmailCodes({
  pending,
  busy,
  oldCode,
  newCode,
  onOldCode,
  onNewCode,
  onConfirm,
  onResend,
  onCancel,
}: {
  pending: EmailChangeView;
  busy: string;
  oldCode: string;
  newCode: string;
  onOldCode: (value: string) => void;
  onNewCode: (value: string) => void;
  onConfirm: (event: FormEvent, pending: EmailChangeView) => void;
  onResend: (pending: EmailChangeView) => void;
  onCancel: () => void;
}) {
  const digits = (value: string) => value.replace(/\D/g, "").slice(0, 6);
  return (
    <form className={styles.form} onSubmit={(event) => onConfirm(event, pending)}>
      <p>
        <strong>{text.email.awaiting(pending.newEmail)}</strong>
      </p>
      <label htmlFor="security-old-code">{text.email.oldCode}</label>
      <input
        id="security-old-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        required
        maxLength={6}
        aria-describedby="security-code-hint"
        value={oldCode}
        onChange={(event) => onOldCode(digits(event.target.value))}
      />
      <label htmlFor="security-new-code">{text.email.newCode}</label>
      <input
        id="security-new-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        required
        maxLength={6}
        aria-describedby="security-code-hint"
        value={newCode}
        onChange={(event) => onNewCode(digits(event.target.value))}
      />
      <small id="security-code-hint" className="muted">
        {text.email.codeHint}
      </small>
      <button type="submit" className={styles.primary} disabled={busy !== ""}>
        {busy === "confirm" ? text.email.confirming : text.email.confirm}
      </button>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.button}
          disabled={busy !== ""}
          onClick={() => onResend(pending)}
        >
          {busy === "request" ? text.email.sending : text.email.resend}
        </button>
        <button type="button" className={styles.button} disabled={busy !== ""} onClick={onCancel}>
          {busy === "cancel" ? text.email.cancelling : text.email.cancel}
        </button>
      </div>
    </form>
  );
}
