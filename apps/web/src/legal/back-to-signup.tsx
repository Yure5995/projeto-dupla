"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readLogin } from "../auth/login-draft";
import { legalCopy } from "./content";

/** Volta para o aceite. Só aparece para quem está no meio do cadastro. */
export function BackToSignup() {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setPending(readLogin()?.step === "signup");
  }, []);
  if (!pending) return null;
  return (
    <Link className="auth-link" href="/entrar">
      {legalCopy.backToSignup}
    </Link>
  );
}
