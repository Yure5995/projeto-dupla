"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AuthFailure } from "../auth/client";
import { AdminLogin } from "./admin-login";
import styles from "./admin.module.css";
import { adminClient, isSessionClosed, type AdminClient } from "./client";
import { adminCopy as text } from "./copy";

interface AdminSession {
  client: AdminClient;
  /** E-mail mascarado de quem entrou. */
  email: string;
  /** Passe todo erro da API por aqui. Se a sessão acabou, volta para a entrada e devolve `true`. */
  closedBy: (result: AuthFailure) => boolean;
}

const AdminContext = createContext<AdminSession | null>(null);

export function useAdmin(): AdminSession {
  const session = useContext(AdminContext);
  if (!session) throw new Error("useAdmin fora do painel.");
  return session;
}

type View =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "out"; notice: string }
  | { phase: "in"; email: string };

/**
 * Layout do painel: a entrada, ou o menu com a tela pedida. Toda tela em /painel passa por aqui. Esconder a tela é
 * só conforto: quem barra de verdade é a API, em cada chamada.
 */
export function AdminPanel({ children }: { children: ReactNode }) {
  const client = useMemo(() => adminClient(), []);
  const pathname = usePathname();
  const [view, setView] = useState<View>({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const result = await client.me();
    if (result.ok) setView({ phase: "in", email: result.email });
    else if (isSessionClosed(result)) {
      // Quem só abriu o endereço não precisa de aviso; quem tinha sessão, sim.
      setView({
        phase: "out",
        notice: result.code.startsWith("session_") ? result.message : "",
      });
    } else setView({ phase: "error", message: result.message });
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  const closedBy = useCallback((result: AuthFailure) => {
    if (!isSessionClosed(result)) return false;
    setView({ phase: "out", notice: result.message });
    return true;
  }, []);

  async function logout() {
    setBusy(true);
    const result = await client.logout();
    setBusy(false);
    setError(result.ok ? "" : result.message);
    if (result.ok) setView({ phase: "out", notice: text.signedOut });
  }

  const session = useMemo(
    () => (view.phase === "in" ? { client, email: view.email, closedBy } : null),
    [client, closedBy, view],
  );

  if (session) {
    return (
      <AdminContext value={session}>
        <div className={styles.bar}>
          <nav className={styles.menu} aria-label={text.menu}>
            {text.menuItems.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            onClick={() => void logout()}
          >
            {text.logout}
          </button>
        </div>
        {error && (
          <p className="card-error" role="alert">
            {error}
          </p>
        )}
        {children}
      </AdminContext>
    );
  }
  return (
    <>
      <h1>{view.phase === "out" ? text.login.title : text.title}</h1>
      {view.phase === "loading" && <p className="muted">{text.loading}</p>}
      {view.phase === "error" && (
        <>
          <p className="card-error" role="alert">
            {view.message}
          </p>
          <button type="button" className={styles.button} onClick={() => void load()}>
            {text.retry}
          </button>
        </>
      )}
      {view.phase === "out" && (
        <AdminLogin client={client} notice={view.notice} onEnter={() => void load()} />
      )}
    </>
  );
}
