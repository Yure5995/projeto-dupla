"use client";

import { useState, type FormEvent } from "react";
import type { AuthFailure } from "../auth/client";
import { Card } from "../components";
import styles from "./admin.module.css";
import { isSessionClosed, type AdminClient } from "./client";
import { adminCopy } from "./copy";
import { QrCode } from "./qr-code";

const text = adminCopy.login;

// E-mail → código → (primeiro acesso: código de cadastro → QR code) → código do app autenticador → dentro.
// O segredo do cadastro vive só neste estado: some ao confirmar, ao recomeçar e ao fechar a tela.
type Step =
  | { phase: "email" }
  | { phase: "emailCode"; email: string }
  | { phase: "setupCode" }
  | { phase: "scan"; secret: string; otpauthUrl: string }
  | { phase: "secondFactor" };

const START: Step = { phase: "email" };

function CodeField({ label, error }: { label: string; error: boolean }) {
  return (
    <label>
      {label}
      <input
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        autoFocus
        aria-describedby={error ? "auth-error" : undefined}
      />
    </label>
  );
}

export function AdminLogin({
  client,
  notice,
  onEnter,
}: {
  client: AdminClient;
  /** Por que a pessoa voltou para cá (saiu, a sessão acabou). */
  notice: string;
  onEnter: () => void;
}) {
  const [step, setStep] = useState<Step>(START);
  const [status, setStatus] = useState(notice);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function go(next: Step, announcement = "") {
    setError("");
    setStatus(announcement);
    setStep(next);
  }

  function fail(result: AuthFailure) {
    // A sessão à espera do segundo fator dura pouco: acabou, recomeça do e-mail.
    if (isSessionClosed(result) || result.code === "second_factor_already_set") go(START);
    // O código de cadastro venceu com o QR code na tela: o segredo não serve mais.
    else if (result.code === "invalid_setup_code") go({ phase: "setupCode" });
    setStatus("");
    setError(result.message);
  }

  async function advance(value: string) {
    if (step.phase === "email") {
      const email = value.toLowerCase();
      const result = await client.requestCode(email);
      return result.ok ? go({ phase: "emailCode", email }, text.codeSent(email)) : fail(result);
    }
    if (step.phase === "emailCode") {
      const result = await client.login(step.email, value);
      if (!result.ok) return fail(result);
      return go({
        phase: result.nextStep === "second_factor_setup" ? "setupCode" : "secondFactor",
      });
    }
    if (step.phase === "setupCode") {
      const result = await client.setup(value);
      if (!result.ok) return fail(result);
      return go({ phase: "scan", secret: result.secret, otpauthUrl: result.otpauthUrl });
    }
    const result =
      step.phase === "scan" ? await client.confirmSetup(value) : await client.secondFactor(value);
    if (!result.ok) return fail(result);
    go(START);
    onEnter();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = event.currentTarget.querySelector("input");
    const value = field?.value.trim();
    if (!value || busy) return;
    setBusy(true);
    await advance(value);
    setBusy(false);
  }

  const described = error ? "auth-error" : undefined;
  const button = {
    email: text.request,
    emailCode: text.next,
    setupCode: text.next,
    scan: text.confirm,
    secondFactor: text.enter,
  }[step.phase];

  return (
    <div className="auth-preview">
      <Card title={text.heading}>
        {client.mock && <p className="muted">{text.mockNotice}</p>}
        <p className="auth-status" role="status">
          {status}
        </p>
        <form
          key={step.phase}
          className="auth-form"
          method="post"
          onSubmit={(event) => void submit(event)}
        >
          {step.phase === "email" && (
            <>
              <p>{text.intro}</p>
              <label>
                {text.email}
                <input
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  required
                  aria-describedby={described}
                />
              </label>
            </>
          )}
          {step.phase === "emailCode" && <CodeField label={text.emailCode} error={!!error} />}
          {step.phase === "setupCode" && (
            <>
              <p>{text.setupIntro}</p>
              <label>
                {text.setupCode}
                <input
                  type="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  maxLength={64}
                  required
                  autoFocus
                  aria-describedby={described}
                />
              </label>
            </>
          )}
          {step.phase === "scan" && (
            <>
              <p>{text.scanIntro}</p>
              <QrCode text={step.otpauthUrl} label={text.qr} />
              <p>
                {text.manual}{" "}
                <code className={styles.secret}>{step.secret.match(/.{1,4}/g)?.join(" ")}</code>
              </p>
              <CodeField label={text.confirmCode} error={!!error} />
            </>
          )}
          {step.phase === "secondFactor" && (
            <>
              <p>{text.secondFactorIntro}</p>
              <CodeField label={text.secondFactor} error={!!error} />
            </>
          )}
          <button type="submit" disabled={busy}>
            {busy ? text.busy : button}
          </button>
        </form>
        {error && (
          <p id="auth-error" role="alert">
            {error}
          </p>
        )}
        {step.phase === "secondFactor" && <p className="muted">{text.lostPhone}</p>}
        {step.phase !== "email" && (
          <button className="auth-back" type="button" disabled={busy} onClick={() => go(START)}>
            {text.restart}
          </button>
        )}
      </Card>
    </div>
  );
}
