"use client";

import { Consent, type ConsentInput } from "@rumo/tipos";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Card } from "../components";
import { legalVersions } from "../legal/content";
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
  | {
      phase: "verify";
      method: "otp" | "signup";
      challenge: Challenge;
      remember: boolean;
      isNewUser: boolean;
    }
  | { phase: "consent"; remember: boolean }
  | { phase: "complete"; remember: boolean; consent?: ConsentInput };

const codeLifetime = 10 * 60 * 1000;
const attemptLimit = 5;
// Mesma regra do mock do contrato: e-mail que começa com "novo" é conta nova.
const newAccountPrefix = "novo";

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
    const email =
      form.querySelector<HTMLInputElement>("#demo-email")?.value.trim().toLowerCase() ?? "";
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
    // Cadastro sempre cria conta nova; no código por e-mail, segue a regra do mock.
    const isNewUser = method === "signup" || email.startsWith(newAccountPrefix);
    show(
      { phase: "verify", method, challenge: newChallenge(), remember, isNewUser },
      text.codeSent,
    );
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
    // Conta nova: o verify real responde consent_required sem gastar o código.
    if (pending.isNewUser) {
      show({ phase: "consent", remember: pending.remember }, text.consentRequired);
      return;
    }
    show({ phase: "complete", remember: pending.remember }, text.signedIn);
  }

  function accept(event: FormEvent<HTMLFormElement>, remember: boolean) {
    event.preventDefault();
    const form = event.currentTarget;
    const accepted = form.querySelector<HTMLInputElement>("#accept-terms")?.checked ?? false;
    const isAdult = form.querySelector<HTMLInputElement>("#declare-adult")?.checked ?? false;
    if (!accepted || !isAdult) {
      setError(text.consentMissing);
      return;
    }
    // Mesmo formato que a web enviará no `consent` do POST /v1/auth/verify.
    const consent = Consent.parse({
      termsVersion: legalVersions.terms,
      privacyVersion: legalVersions.privacy,
      isAdult,
    });
    show({ phase: "complete", remember, consent }, text.signedIn);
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
              <input
                id="demo-email"
                type="email"
                required
                placeholder={text.demoEmail}
                maxLength={254}
              />
            </label>
            {view.method === "otp" && <p className="muted">{text.newAccountHint}</p>}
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
        {view.phase === "consent" && (
          <form
            className="auth-form"
            method="post"
            onSubmit={(event) => accept(event, view.remember)}
          >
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
            <label className="auth-check">
              <input
                type="checkbox"
                id="accept-terms"
                required
                aria-describedby={error ? "auth-error" : undefined}
              />
              {text.acceptTerms}
            </label>
            <label className="auth-check">
              <input
                type="checkbox"
                id="declare-adult"
                required
                aria-describedby={error ? "auth-error" : undefined}
              />
              {text.declareAdult}
            </label>
            <button type="submit">{text.createAccount}</button>
          </form>
        )}
        {view.phase === "complete" && (
          <div className="auth-actions">
            <p>{text.signedInMessage}</p>
            {view.remember && <p>{text.remembered}</p>}
            {view.consent && (
              <p>{text.consentSaved(view.consent.termsVersion, view.consent.privacyVersion)}</p>
            )}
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
        {(view.phase === "details" || view.phase === "verify" || view.phase === "consent") && (
          <button className="auth-back" type="button" onClick={() => show({ phase: "choose" })}>
            {text.back}
          </button>
        )}
      </Card>
    </div>
  );
}
