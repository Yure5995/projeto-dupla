"use client";

import { useState, type FormEvent } from "react";
import { Card } from "../components";
import { authCopy as text } from "./copy";

type Method = "otp" | "password" | "signup";
type Challenge = {
  code: string;
  expiresAt: number;
  attempts: number;
  locked: boolean;
};
type View =
  | { phase: "choose" }
  | { phase: "details"; method: Method }
  | { phase: "verify"; method: "otp" | "signup"; challenge: Challenge; remember: boolean }
  | { phase: "complete"; remember: boolean };

const codeLifetime = 10 * 60 * 1000;
const attemptLimit = 5;

function newChallenge(): Challenge {
  const sample = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  return {
    code: String(sample % 1_000_000).padStart(6, "0"),
    expiresAt: Date.now() + codeLifetime,
    attempts: 0,
    locked: false,
  };
}

export function AuthPreview() {
  const [view, setView] = useState<View>({ phase: "choose" });
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  function show(next: View, announcement = "") {
    setError("");
    setStatus(announcement);
    setView(next);
  }

  function submitDetails(event: FormEvent<HTMLFormElement>, method: Method) {
    event.preventDefault();
    const form = event.currentTarget;
    const remember = form.querySelector<HTMLInputElement>("#remember-device")?.checked ?? false;
    if (method === "signup") {
      const password = form.querySelector<HTMLInputElement>("#demo-password");
      const confirm = form.querySelector<HTMLInputElement>("#demo-password-confirm");
      if (!password || !confirm) return;
      if (password.value !== confirm.value) {
        setError(text.mismatch);
        confirm.focus();
        return;
      }
    }
    event.currentTarget.reset();
    if (method === "password") {
      show({ phase: "complete", remember }, text.signedIn);
      return;
    }
    show({ phase: "verify", method, challenge: newChallenge(), remember }, text.codeSent);
  }

  function verify(event: FormEvent<HTMLFormElement>, pending: Extract<View, { phase: "verify" }>) {
    event.preventDefault();
    const { challenge } = pending;
    if (challenge.locked) return;
    if (Date.now() >= challenge.expiresAt) {
      setView({ ...pending, challenge: { ...challenge, locked: true } });
      setError(text.expired);
      return;
    }
    const input = event.currentTarget.elements.item(0);
    if (!(input instanceof HTMLInputElement)) return;
    if (input.value !== challenge.code) {
      const attempts = challenge.attempts + 1;
      const locked = attempts >= attemptLimit;
      setView({ ...pending, challenge: { ...challenge, attempts, locked } });
      setError(locked ? text.attempts : text.wrongCode);
      return;
    }
    show({ phase: "complete", remember: pending.remember }, text.signedIn);
  }

  return (
    <div className="auth-preview">
      <Card title={text.label}>
        <p className="muted">{text.notice}</p>
        <p className="auth-status" role="status">
          {status}
        </p>
        {view.phase === "choose" && (
          <div className="auth-actions">
            <button type="button" onClick={() => show({ phase: "details", method: "otp" })}>
              {text.otp}
            </button>
            <button type="button" onClick={() => show({ phase: "details", method: "password" })}>
              {text.passwordLogin}
            </button>
            <button type="button" onClick={() => show({ phase: "details", method: "signup" })}>
              {text.signup}
            </button>
            <button
              type="button"
              onClick={() => show({ phase: "complete", remember: false }, text.signedIn)}
            >
              {text.google}
            </button>
          </div>
        )}
        {view.phase === "details" && (
          <form
            className="auth-form"
            method="post"
            autoComplete="off"
            onSubmit={(event) => submitDetails(event, view.method)}
          >
            <label>
              {text.email}
              <input type="email" required placeholder={text.demoEmail} maxLength={254} />
            </label>
            {view.method !== "otp" && (
              <label>
                {text.password}
                <input id="demo-password" type="password" autoComplete="new-password" required />
              </label>
            )}
            {view.method === "signup" && (
              <label>
                {text.confirmPassword}
                <input
                  id="demo-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-describedby={error ? "auth-error" : undefined}
                />
              </label>
            )}
            <label className="auth-check">
              <input type="checkbox" id="remember-device" />
              {text.keep}
            </label>
            <button type="submit">{text.request}</button>
          </form>
        )}
        {view.phase === "verify" && (
          <form className="auth-form" method="post" onSubmit={(event) => verify(event, view)}>
            <p>{view.method === "signup" ? text.signUpVerification : text.loginVerification}</p>
            <p>
              {text.codeHint} <strong>{view.challenge.code}</strong>
            </p>
            <label>
              {text.code}
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                disabled={view.challenge.locked}
                aria-describedby={error ? "auth-error" : undefined}
              />
            </label>
            <button type="submit" disabled={view.challenge.locked}>
              {text.verify}
            </button>
            <button
              type="button"
              onClick={() => show({ ...view, challenge: newChallenge() }, text.codeSent)}
            >
              {text.resend}
            </button>
          </form>
        )}
        {view.phase === "complete" && (
          <div className="auth-actions">
            <p>{text.signedInMessage}</p>
            {view.remember && <p>{text.remembered}</p>}
            <button type="button" onClick={() => show({ phase: "choose" })}>
              {text.logout}
            </button>
          </div>
        )}
        {error && (
          <p id="auth-error" role="alert">
            {error}
          </p>
        )}
        {(view.phase === "details" || view.phase === "verify") && (
          <button className="auth-back" type="button" onClick={() => show({ phase: "choose" })}>
            {text.back}
          </button>
        )}
      </Card>
    </div>
  );
}
