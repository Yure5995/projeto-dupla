"use client";

import { Consent, Cpf } from "@rumo/tipos";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import { legalVersions } from "../legal/content";
import { authClient, type AuthFailure } from "./client";
import { authCopy as text } from "./copy";
import { diagnosisCopy } from "../diagnosis/copy";
import { clearDiagnosisDraft, hasOpenDiagnosis } from "../diagnosis/draft";
import { clearOfflineData } from "../offline/clear";

// Fluxo da D-05 e do docs/CONTRATO-LOGIN.md: e-mail → código → CPF e aceite (só conta nova) → dentro.
type Pending = { email: string; remember: boolean };
type View =
  | { phase: "email" }
  | ({ phase: "verify"; locked: boolean } & Pending)
  | ({ phase: "consent"; code: string } & Pending)
  | ({ phase: "complete"; isNewUser: boolean } & Pending);

// Só o e-mail e o "lembrar", sem a fase de onde veio (para não levar a fase antiga junto no spread).
const pendingOf = ({ email, remember }: Pending): Pending => ({ email, remember });

// Erros em que o código não serve mais: a pessoa precisa pedir outro (contrato, seção 3).
const deadCode = new Set(["code_expired", "too_many_attempts"]);

// Erros do cadastro que a pessoa resolve na própria tela do aceite: o código continua valendo.
const signupErrors = new Set(["cpf_required", "signup_refused", "validation_failed"]);

function useClock(deadline: number) {
  const [now, setNow] = useState(() => Date.now());
  const active = deadline > now;
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [active, deadline]);
  return now;
}

export function Login() {
  const client = useMemo(() => authClient(), []);
  const [view, setView] = useState<View>({ phase: "email" });
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  // Momento a partir do qual dá para pedir código de novo (reenvio ou 429 com Retry-After).
  const [waitUntil, setWaitUntil] = useState(0);
  const now = useClock(waitUntil);
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  function show(next: View, announcement = "") {
    setError("");
    setStatus(announcement);
    setView(next);
  }

  function fail(result: AuthFailure) {
    setStatus("");
    setError(result.message);
    if (result.retryAfter) setWaitUntil(Date.now() + result.retryAfter * 1000);
  }

  async function sendCode(from: Pending, announcement: string) {
    const pending = pendingOf(from);
    setBusy(true);
    const result = await client.requestCode(pending.email);
    setBusy(false);
    if (!result.ok) return fail(result);
    setWaitUntil(Date.now() + result.resendInSeconds * 1000);
    show({ phase: "verify", locked: false, ...pending }, announcement);
  }

  function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = form.querySelector<HTMLInputElement>("#login-email")?.value.trim().toLowerCase();
    const remember = form.querySelector<HTMLInputElement>("#remember-device")?.checked ?? false;
    if (!email) return;
    void sendCode({ email, remember }, text.codeSent(email));
  }

  // `cpf` só vem da tela do cadastro, junto com o aceite. Não fica guardado no estado da tela.
  async function verify(from: Pending, code: string, cpf?: string) {
    const pending = pendingOf(from);
    const consent = cpf
      ? Consent.parse({
          termsVersion: legalVersions.terms,
          privacyVersion: legalVersions.privacy,
          isAdult: true,
        })
      : undefined;
    setBusy(true);
    const result = await client.verify({
      email: pending.email,
      code,
      rememberDevice: pending.remember,
      ...(consent && cpf ? { consent, cpf } : {}),
    });
    setBusy(false);
    if (result.ok) {
      const message = result.isNewUser ? text.accountCreated : text.signedIn;
      return show({ phase: "complete", isNewUser: result.isNewUser, ...pending }, message);
    }
    // Conta nova: o código não é gasto, e o mesmo verify volta com o aceite.
    if (result.code === "consent_required") {
      return show({ phase: "consent", code, ...pending }, text.consentRequired);
    }
    if (cpf && signupErrors.has(result.code)) return fail(result);
    setView({ phase: "verify", locked: deadCode.has(result.code), ...pending });
    fail(result);
  }

  function submitCode(event: FormEvent<HTMLFormElement>, pending: Pending) {
    event.preventDefault();
    const input = event.currentTarget.querySelector<HTMLInputElement>("#login-code");
    if (input) void verify(pending, input.value);
  }

  function accept(event: FormEvent<HTMLFormElement>, pending: Pending & { code: string }) {
    event.preventDefault();
    const form = event.currentTarget;
    const accepted = form.querySelector<HTMLInputElement>("#accept-terms")?.checked ?? false;
    const isAdult = form.querySelector<HTMLInputElement>("#declare-adult")?.checked ?? false;
    if (!accepted || !isAdult) {
      setError(text.consentMissing);
      return;
    }
    const cpf = Cpf.safeParse(form.querySelector<HTMLInputElement>("#signup-cpf")?.value ?? "");
    if (!cpf.success) {
      setError(text.cpfInvalid);
      return;
    }
    setError("");
    void verify(pending, pending.code, cpf.data);
  }

  async function logout() {
    setBusy(true);
    const result = await client.logout();
    // Os dados guardados para abrir sem internet saem mesmo se a saída falhar (M7-19).
    await clearOfflineData();
    setBusy(false);
    if (!result.ok) return fail(result);
    clearDiagnosisDraft();
    show({ phase: "email" }, text.signedOut);
  }

  const errorProps = error ? { "aria-describedby": "auth-error" } : {};

  return (
    <div className="auth-preview">
      <Card title={text.label}>
        {client.mock && <p className="muted">{text.mockNotice}</p>}
        <p className="auth-status" role="status">
          {status}
        </p>
        {view.phase === "email" && (
          <form className="auth-form" method="post" onSubmit={requestCode}>
            <p>{text.intro}</p>
            <label>
              {text.email}
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                placeholder={text.emailPlaceholder}
                maxLength={254}
                {...errorProps}
              />
            </label>
            <label className="auth-check">
              <input type="checkbox" id="remember-device" />
              {text.keep}
            </label>
            <button type="submit" disabled={busy || wait > 0}>
              {busy ? text.sending : wait > 0 ? text.retryIn(wait) : text.request}
            </button>
          </form>
        )}
        {view.phase === "verify" && (
          <form
            key={view.email}
            className="auth-form"
            method="post"
            onSubmit={(event) => submitCode(event, view)}
          >
            <label>
              {text.code}
              <input
                id="login-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                disabled={view.locked}
                {...errorProps}
              />
            </label>
            <button type="submit" disabled={busy || view.locked}>
              {busy ? text.checking : text.verify}
            </button>
            <button
              type="button"
              disabled={busy || wait > 0}
              onClick={() => void sendCode(view, text.codeResent)}
            >
              {wait > 0 ? text.resendIn(wait) : text.resend}
            </button>
          </form>
        )}
        {view.phase === "consent" && (
          <form className="auth-form" method="post" onSubmit={(event) => accept(event, view)}>
            <p>{text.consentIntro}</p>
            <ul className="consent-links">
              <li>
                <Link href="/termos" target="_blank" rel="noopener">
                  {text.termsLink}
                </Link>
              </li>
              <li>
                <Link href="/privacidade" target="_blank" rel="noopener">
                  {text.privacyLink}
                </Link>
              </li>
              <li>
                <Link href="/meus-dados" target="_blank" rel="noopener">
                  {text.dataLink}
                </Link>
              </li>
            </ul>
            <label>
              {text.cpf}
              <input
                id="signup-cpf"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                required
                aria-describedby={error ? "cpf-purpose auth-error" : "cpf-purpose"}
              />
            </label>
            <p id="cpf-purpose" className="muted">
              {text.cpfPurpose}
            </p>
            <label className="auth-check">
              <input type="checkbox" id="accept-terms" required {...errorProps} />
              {text.acceptTerms}
            </label>
            <label className="auth-check">
              <input type="checkbox" id="declare-adult" required {...errorProps} />
              {text.declareAdult}
            </label>
            <button type="submit" disabled={busy}>
              {text.createAccount}
            </button>
          </form>
        )}
        {view.phase === "complete" && (
          <div className="auth-actions">
            <p>{text.signedInAs(view.email)}</p>
            <p>{view.remember ? text.remembered : text.notRemembered}</p>
            {hasOpenDiagnosis() && (
              <Link className="auth-link" href="/diagnostico">
                {diagnosisCopy.resume}
              </Link>
            )}
            <button type="button" disabled={busy} onClick={() => void logout()}>
              {text.logout}
            </button>
          </div>
        )}
        {error && (
          <p id="auth-error" role="alert">
            {error}
          </p>
        )}
        {(view.phase === "verify" || view.phase === "consent") && (
          <button className="auth-back" type="button" onClick={() => show({ phase: "email" })}>
            {text.back}
          </button>
        )}
      </Card>
    </div>
  );
}
