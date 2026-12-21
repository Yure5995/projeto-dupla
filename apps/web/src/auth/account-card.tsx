"use client";

import type { UserView } from "@rumo/tipos";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Card } from "../components";
import { copy } from "../copy";
import { authClient, type AuthResult } from "./client";
import { authCopy } from "./copy";
import { clearDiagnosisDraft } from "../diagnosis/draft";
import { clearOfflineData } from "../offline/clear";

const text = copy.sections.mais;

export function AccountCard() {
  const client = useMemo(() => authClient(), []);
  const [session, setSession] = useState<AuthResult<{ user: UserView | null }> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    let active = true;
    void client.currentUser().then((result) => {
      if (active) setSession(result);
    });
    return () => {
      active = false;
    };
  }, [client, attempt]);

  async function logout() {
    setBusy(true);
    setError("");
    const result = await client.logout();
    // Os dados guardados para abrir sem internet saem mesmo se a saída falhar (M7-19).
    await clearOfflineData();
    setBusy(false);
    if (!result.ok) return setError(result.message);
    clearDiagnosisDraft();
    setSession({ ok: true, user: null });
    setStatus(authCopy.signedOut);
  }

  return (
    <Card title={text.heading}>
      <div className="auth-preview">
        <p className="auth-status" role="status">
          {!session ? text.checkingAccount : status}
        </p>
        {session && !session.ok && (
          <>
            <p role="alert">{session.message}</p>
            <button
              type="button"
              onClick={() => {
                setSession(null);
                setAttempt((value) => value + 1);
              }}
            >
              {text.retry}
            </button>
          </>
        )}
        {session?.ok &&
          (session.user ? (
            <>
              <p>{authCopy.signedInAs(session.user.email)}</p>
              <button type="button" disabled={busy} onClick={() => void logout()}>
                {authCopy.logout}
              </button>
              {error && <p role="alert">{error}</p>}
            </>
          ) : (
            <>
              <p className="muted">{client.mock ? text.description : text.signedOut}</p>
              <Link className="auth-link" href="/entrar">
                {authCopy.open}
              </Link>
            </>
          ))}
      </div>
    </Card>
  );
}
