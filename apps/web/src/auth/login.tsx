"use client";

import { Consent, Cpf } from "@rumo/tipos";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import { legalVersions } from "../legal/content";
import { authClient, type AuthFailure } from "./client";
import { authCopy as text } from "./copy";
import { clearLogin, readLogin, saveCodeSent, saveSignupStep } from "./login-draft";
import { diagnosisCopy } from "../diagnosis/copy";
import { clearDiagnosisDraft, hasOpenDiagnosis } from "../diagnosis/draft";
import { clearOfflineData } from "../offline/clear";
import { useReady } from "../ready";

// Fluxo da D-05 e do docs/CONTRATO-LOGIN.md: e-mail → código → CPF e aceite (só conta nova) → dentro.
type Pending = { email: string; remember: boolean };
type View =
  | { phase: "email" }
  | ({ phase: "verify"; locked: boolean } & Pending)
  | ({ phase: "consent" } & Pending)
  | ({ phase: "complete"; isNewUser: boolean } & Pending);

// Só o e-mail e o "lembrar", sem a fase de onde veio (para não levar a fase antiga junto no spread).
const pendingOf = ({ email, remember }: Pending): Pending => ({ email, remember });

// Erros em que o código, ou o passe do cadastro, não serve mais: a pessoa precisa pedir outro código
// (contrato, seção 3).
const deadCode = new Set(["code_expired", "too_many_attempts", "signup_expired"]);

/** Espera na tela para pedir o código com outro e-mail (#366). Para o mesmo, vale o tempo da API. */
const OTHER_EMAIL_SECONDS = 10;

const normalize = (email: string) => email.trim().toLowerCase();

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
  const ready = useReady();
  // Momento a partir do qual dá para pedir código de novo (reenvio ou 429 com Retry-After): um por
  // e-mail, e um curto para qualquer outro, para quem só corrigiu o endereço.
  const [holds, setHolds] = useState<{ byEmail: Record<string, number>; other: number }>({
    byEmail: {},
    other: 0,
  });
  const [typedEmail, setTypedEmail] = useState("");
  const waitEmail = view.phase === "email" ? normalize(typedEmail) : view.email;
  const waitUntil = Math.max(holds.byEmail[waitEmail] ?? 0, holds.other);
  const now = useClock(waitUntil);
  const wait = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  // Volta para a etapa em que a pessoa estava antes de abrir os termos ou recarregar.
  useEffect(() => {
    const saved = readLogin();
    if (!saved) return;
    const pending = { email: saved.email, remember: saved.remember };
    if (saved.step === "signup") {
      setView({ phase: "consent", ...pending });
      setStatus(text.consentRequired);
    } else {
      setView({ phase: "verify", locked: false, ...pending });
      setStatus(text.codeAlreadySent(saved.email));
    }
  }, []);

  function show(next: View, announcement = "") {
    setError("");
    setStatus(announcement);
    setView(next);
  }

  function hold(email: string, seconds: number) {
    const start = Date.now();
    setHolds((current) => ({
      byEmail: { ...current.byEmail, [email]: start + seconds * 1000 },
      other: start + Math.min(seconds, OTHER_EMAIL_SECONDS) * 1000,
    }));
  }

  function fail(result: AuthFailure, email?: string) {
    setStatus("");
    setError(result.message);
    if (result.retryAfter && email) hold(email, result.retryAfter);
  }

  async function sendCode(from: Pending, announcement: string) {
    const pending = pendingOf(from);
    setBusy(true);
    const result = await client.requestCode(pending.email);
    setBusy(false);
    if (!result.ok) return fail(result, pending.email);
    hold(pending.email, result.resendInSeconds);
    saveCodeSent(pending.email, pending.remember);
    show({ phase: "verify", locked: false, ...pending }, announcement);
  }

  function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = normalize(form.querySelector<HTMLInputElement>("#login-email")?.value ?? "");
    const remember = form.querySelector<HTMLInputElement>("#remember-device")?.checked ?? false;
    if (!email) return;
    void sendCode({ email, remember }, text.codeSent(email));
  }

  function entered(pending: Pending, isNewUser: boolean) {
    clearLogin();
    show(
      { phase: "complete", isNewUser, ...pending },
      isNewUser ? text.accountCreated : text.signedIn,
    );
  }

  async function verify(from: Pending, code: string) {
    const pending = pendingOf(from);
    const { email, remember } = pending;
    setBusy(true);
    const result = await client.verify({ email, code, rememberDevice: remember });
    setBusy(false);
    if (result.ok) return entered(pending, result.isNewUser);
    // Conta nova: o código já foi gasto, e a API deixou um passe de 24 horas para terminar o cadastro.
    if (result.code === "consent_required") {
      saveSignupStep(email, remember);
      return show({ phase: "consent", ...pending }, text.consentRequired);
    }
    if (deadCode.has(result.code)) clearLogin();
    setView({ phase: "verify", locked: deadCode.has(result.code), ...pending });
    fail(result, email);
  }

  // O CPF vem do campo da tela e não fica guardado no estado.
  async function signup(from: Pending, cpf: string) {
    const pending = pendingOf(from);
    setBusy(true);
    const result = await client.signup({
      email: pending.email,
      rememberDevice: pending.remember,
      consent: Consent.parse({
        termsVersion: legalVersions.terms,
        privacyVersion: legalVersions.privacy,
        isAdult: true,
      }),
      cpf,
    });
    setBusy(false);
    if (result.ok) return entered(pending, result.isNewUser);
    // Fora o passe que não vale mais, todo erro se resolve nesta mesma tela.
    if (deadCode.has(result.code)) {
      clearLogin();
      setView({ phase: "verify", locked: true, ...pending });
    }
    fail(result);
  }

  function submitCode(event: FormEvent<HTMLFormElement>, pending: Pending) {
    event.preventDefault();
    const input = event.currentTarget.querySelector<HTMLInputElement>("#login-code");
    if (input) void verify(pending, input.value);
  }

  function accept(event: FormEvent<HTMLFormElement>, pending: Pending) {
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
    void signup(pending, cpf.data);
  }

  async function logout() {
    setBusy(true);
    const result = await client.logout();
    // Os dados guardados para abrir sem internet saem mesmo se a saída falhar (M7-19).
    await clearOfflineData();
    setBusy(false);
    if (!result.ok) return fail(result);
    clearDiagnosisDraft();
    setTypedEmail("");
    show({ phase: "email" }, text.signedOut);
  }

  function changeEmail() {
    clearLogin();
    setTypedEmail("");
    show({ phase: "email" });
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
                onChange={(event) => setTypedEmail(event.target.value)}
                {...errorProps}
              />
            </label>
            <label className="auth-check">
              <input type="checkbox" id="remember-device" />
              {text.keep}
            </label>
            <button type="submit" disabled={!ready || busy || wait > 0}>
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
                <Link href="/termos">{text.termsLink}</Link>
              </li>
              <li>
                <Link href="/privacidade">{text.privacyLink}</Link>
              </li>
              <li>
                <Link href="/meus-dados">{text.dataLink}</Link>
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
          <button className="auth-back" type="button" onClick={changeEmail}>
            {text.back}
          </button>
        )}
      </Card>
    </div>
  );
}
