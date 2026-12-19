"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Card } from "../components";
import { adminClient, sessionLost, type AdminFailure, type AdminMe } from "./client";
import { adminCopy as text } from "./copy";
import styles from "./panel.module.css";
import { QrCode } from "./qr-code";

type View =
  | { phase: "loading" }
  | { phase: "email" }
  | { phase: "emailCode"; email: string }
  | { phase: "setupCode" }
  | { phase: "qr"; secret: string; otpauthUrl: string }
  | { phase: "secondFactor" }
  | { phase: "inside"; me: AdminMe; revealed: string | null };

const time = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

/** A chave em grupos de 4, para digitar à mão sem se perder. */
const grouped = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

const field = (form: HTMLFormElement, id: string) =>
  form.querySelector<HTMLInputElement>(`#${id}`)?.value.trim() ?? "";

/** Tela do painel interno (M7-04, RF-ADM-01): entrada com o segundo fator e os dados mascarados. */
export function AdminPanel() {
  const client = useMemo(() => adminClient(), []);
  const [view, setView] = useState<View>({ phase: "loading" });
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void client.me().then((result) => {
      if (!live) return;
      if (!result.ok) {
        setError(result.message);
        setView({ phase: "email" });
      } else if (result.me) setView({ phase: "inside", me: result.me, revealed: null });
      else setView({ phase: "email" });
    });
    return () => {
      live = false;
    };
  }, [client]);

  function show(next: View, message = "") {
    setView(next);
    setStatus(message);
    setError("");
  }

  function fail(result: AdminFailure) {
    if (sessionLost.has(result.code)) return show({ phase: "email" }, text.sessionEnded);
    setError(
      result.retryAfter ? `${result.message} ${text.retryIn(result.retryAfter)}.` : result.message,
    );
  }

  async function run<T>(task: () => Promise<T>): Promise<T> {
    setBusy(true);
    try {
      return await task();
    } finally {
      setBusy(false);
    }
  }

  async function enter() {
    const result = await client.me();
    if (!result.ok) return fail(result);
    if (!result.me) return show({ phase: "email" }, text.sessionEnded);
    show({ phase: "inside", me: result.me, revealed: null }, text.signedIn);
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = field(event.currentTarget, "admin-email");
    const result = await run(() => client.requestCode(email));
    if (!result.ok) return fail(result);
    show({ phase: "emailCode", email }, text.codeSent(email));
  }

  async function login(event: FormEvent<HTMLFormElement>, email: string) {
    event.preventDefault();
    const code = field(event.currentTarget, "admin-email-code");
    const result = await run(() => client.login(email, code));
    if (!result.ok) return fail(result);
    show({ phase: result.nextStep === "second_factor" ? "secondFactor" : "setupCode" });
  }

  async function setup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const setupCode = field(event.currentTarget, "admin-setup-code");
    const result = await run(() => client.setup(setupCode));
    if (!result.ok) return fail(result);
    show({ phase: "qr", secret: result.secret, otpauthUrl: result.otpauthUrl });
  }

  async function secondFactor(event: FormEvent<HTMLFormElement>, first: boolean) {
    event.preventDefault();
    const code = field(event.currentTarget, "admin-totp");
    const result = await run(() => (first ? client.confirm(code) : client.verify(code)));
    if (!result.ok) return fail(result);
    await run(enter);
  }

  async function reveal(me: AdminMe) {
    const result = await run(() => client.revealEmail());
    if (!result.ok) return fail(result);
    show({ phase: "inside", me, revealed: result.email });
  }

  async function logout() {
    const result = await run(() => client.logout());
    if (!result.ok) return fail(result);
    show({ phase: "email" }, text.signedOut);
  }

  const errorProps = error ? { "aria-describedby": "admin-error" } : {};
  const codeInput = (id: string, label: string) => (
    <label>
      {label}
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        {...errorProps}
      />
    </label>
  );

  return (
    <div className={styles.panel}>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <p className="auth-status" role="status">
        {status}
      </p>
      {view.phase === "loading" && <p>{text.loading}</p>}

      {view.phase === "inside" ? (
        <>
          <nav className={styles.menu} aria-label={text.menu}>
            <Link href="/painel" aria-current="page">
              {text.overview}
            </Link>
            <Link href="/">{text.backToApp}</Link>
            <button type="button" disabled={busy} onClick={() => void logout()}>
              {text.logout}
            </button>
          </nav>
          <Card title={text.account}>
            <dl className={styles.facts}>
              <div>
                <dt>{text.emailLabel}</dt>
                <dd>
                  <span>{view.revealed ?? view.me.email}</span>
                  {view.revealed === null && (
                    <button
                      type="button"
                      aria-label={text.revealLabel}
                      disabled={busy}
                      onClick={() => void reveal(view.me)}
                    >
                      {busy ? text.revealing : text.reveal}
                    </button>
                  )}
                </dd>
              </div>
            </dl>
            {view.revealed !== null && <p className="muted">{text.revealedNote}</p>}
            <p>{text.sessionUntil(time(view.me.sessionExpiresAt))}</p>
          </Card>
        </>
      ) : (
        view.phase !== "loading" && (
          <Card
            title={
              view.phase === "email" || view.phase === "emailCode"
                ? text.loginTitle
                : view.phase === "secondFactor"
                  ? text.secondFactorTitle
                  : text.setupTitle
            }
          >
            {view.phase === "email" && (
              <form className="auth-form" method="post" onSubmit={(e) => void requestCode(e)}>
                <p>{text.loginIntro}</p>
                <label>
                  {text.email}
                  <input
                    id="admin-email"
                    type="email"
                    autoComplete="email"
                    required
                    placeholder={text.emailPlaceholder}
                    maxLength={254}
                    {...errorProps}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  {busy ? text.sending : text.request}
                </button>
              </form>
            )}
            {view.phase === "emailCode" && (
              <form className="auth-form" method="post" onSubmit={(e) => void login(e, view.email)}>
                {codeInput("admin-email-code", text.emailCode)}
                <button type="submit" disabled={busy}>
                  {busy ? text.checking : text.verifyEmail}
                </button>
              </form>
            )}
            {view.phase === "setupCode" && (
              <form className="auth-form" method="post" onSubmit={(e) => void setup(e)}>
                <p>{text.setupIntro}</p>
                <label>
                  {text.setupCode}
                  <input
                    id="admin-setup-code"
                    type="text"
                    autoComplete="off"
                    required
                    maxLength={64}
                    {...errorProps}
                  />
                </label>
                <button type="submit" disabled={busy}>
                  {busy ? text.checking : text.continue}
                </button>
              </form>
            )}
            {view.phase === "qr" && (
              <form
                className="auth-form"
                method="post"
                onSubmit={(e) => void secondFactor(e, true)}
              >
                <p>{text.qrIntro}</p>
                <div className={styles.qr}>
                  <QrCode value={view.otpauthUrl} label={text.qrLabel} />
                </div>
                <p>
                  {text.secretLabel}: <code className={styles.secret}>{grouped(view.secret)}</code>
                </p>
                <p className="muted">{text.qrWarning}</p>
                {codeInput("admin-totp", text.totpCode)}
                <button type="submit" disabled={busy}>
                  {busy ? text.checking : text.confirmSetup}
                </button>
              </form>
            )}
            {view.phase === "secondFactor" && (
              <form
                className="auth-form"
                method="post"
                onSubmit={(e) => void secondFactor(e, false)}
              >
                <p>{text.secondFactorIntro}</p>
                {codeInput("admin-totp", text.totpCode)}
                <button type="submit" disabled={busy}>
                  {busy ? text.checking : text.enter}
                </button>
              </form>
            )}
            {view.phase !== "email" && (
              <button className="auth-back" type="button" onClick={() => show({ phase: "email" })}>
                {text.back}
              </button>
            )}
          </Card>
        )
      )}
      {error && (
        <p id="admin-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
