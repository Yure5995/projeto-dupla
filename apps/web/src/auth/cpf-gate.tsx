"use client";

import { Cpf } from "@rumo/tipos";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Card } from "../components";
import { profileClient } from "../profile/client";
import { authCopy as text } from "./copy";
import { opensWithoutCpf } from "./cpf-gate-paths";

// Pede o CPF a quem criou a conta antes do M2-24, no lugar da tela que a pessoa abriu.
// "unknown" mostra a tela normal: sem login ou com a API fora do ar, ninguém fica preso aqui.
type CpfState = "unknown" | "missing" | "present";

export function CpfGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const open = opensWithoutCpf(pathname);
  const client = useMemo(() => profileClient(), []);
  const [state, setState] = useState<CpfState>("unknown");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(false);
    setError("");
    // É nestas telas que se entra e sai da conta, então a resposta antiga não vale mais.
    if (open) return setState("unknown");
    if (state !== "unknown") return;
    let active = true;
    void client.get({ quiet: true }).then((result) => {
      if (active && result.ok) setState(result.value.maskedCpf ? "present" : "missing");
    });
    return () => {
      active = false;
    };
    // `state` fica fora: a conferência é por troca de tela, e não a cada resposta.
  }, [client, open, pathname]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = event.currentTarget.querySelector<HTMLInputElement>("#account-cpf")?.value ?? "";
    const cpf = Cpf.safeParse(typed);
    if (!cpf.success) return setError(text.cpfInvalid);
    setError("");
    setBusy(true);
    const result = await client.setCpf(cpf.data);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setSaved(true);
    setState("present");
  }

  if (open || state !== "missing") {
    return (
      <>
        {saved && (
          <p className="muted" role="status">
            {text.cpfGateSaved}
          </p>
        )}
        {children}
      </>
    );
  }

  return (
    <>
      <h1>{text.cpfGateTitle}</h1>
      <div className="auth-preview">
        <Card title={text.cpfGateHeading}>
          <form className="auth-form" method="post" onSubmit={(event) => void submit(event)}>
            <p>{text.cpfGateIntro}</p>
            <label>
              {text.cpf}
              <input
                id="account-cpf"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={14}
                required
                aria-describedby={error ? "account-cpf-purpose auth-error" : "account-cpf-purpose"}
              />
            </label>
            <p id="account-cpf-purpose" className="muted">
              {text.cpfPurpose}
            </p>
            <button type="submit" disabled={busy}>
              {busy ? text.cpfGateSaving : text.cpfGateSave}
            </button>
          </form>
          {error && (
            <p id="auth-error" role="alert">
              {error}
            </p>
          )}
          <Link className="auth-link" href="/mais">
            {text.cpfGateLeave}
          </Link>
        </Card>
      </div>
    </>
  );
}
