"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { safeReturnPath, saveReturnPath, takeReturnPath } from "./return-path";
import { onSignedIn } from "./session-events";

/** Na tela Entrar: depois do login, volta para a tela de onde a pessoa veio (#348). */
export function ReturnAfterLogin({ to }: { to: string | undefined }) {
  const router = useRouter();
  useEffect(() => {
    const path = safeReturnPath(to);
    if (path) saveReturnPath(path);
    return onSignedIn(() => {
      const saved = takeReturnPath();
      if (saved) router.replace(saved);
    });
  }, [router, to]);
  return null;
}
