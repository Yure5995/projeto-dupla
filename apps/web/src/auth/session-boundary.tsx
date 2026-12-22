"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Card } from "../components";
import { authCopy } from "./copy";
import { signInHref } from "./return-path";
import { clearSignedOut, onSignedOutChange, signedOutAt } from "./session-events";

const text = authCopy.signedOutNotice;

// Telas que servem também sem conta. Nelas o aviso entra só na parte que precisa da sessão.
const openWithoutAccount = ["/diagnostico", "/entrar", "/licoes", "/mais", "/planejar"];

/** Diz se a tela aberta tentou ler dados sem sessão. */
export function useSignedOut(): boolean {
  const pathname = usePathname();
  const path = useSyncExternalStore(onSignedOutChange, signedOutAt, () => null);
  return path === pathname;
}

/** O texto e o botão Entrar, que depois do login volta para esta tela. */
export function SignInPrompt() {
  const pathname = usePathname();
  return (
    <>
      <p role="alert">{text.description}</p>
      <Link className="auth-link" href={signInHref(pathname)}>
        {authCopy.open}
      </Link>
    </>
  );
}

/** O único aviso de "sessão não aberta" (#348). */
export function SignInNotice() {
  return (
    <Card title={text.heading}>
      <SignInPrompt />
    </Card>
  );
}

/** Troca uma parte da tela pelo aviso quando não há sessão. */
export function SessionBoundary({ children }: { children: ReactNode }) {
  return useSignedOut() ? <SignInNotice /> : children;
}

/** O mesmo, para a tela inteira: fica no layout e vale para toda tela que precisa de conta. */
export function ScreenSessionBoundary({ children }: { children: ReactNode }) {
  const signedOut = useSignedOut();
  const pathname = usePathname();
  useEffect(() => clearSignedOut, [pathname]);
  const open = openWithoutAccount.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!signedOut || open) return children;
  return (
    <>
      <h1>{text.title}</h1>
      <SignInNotice />
    </>
  );
}
