import { reportSignedOut } from "./session-events";

let activeRenewal: Promise<boolean> | undefined;
let lastRenewal: Promise<boolean> | undefined;

function renewSession(): Promise<boolean> {
  activeRenewal ??= fetch("/api/v1/auth/refresh", {
    method: "POST",
    credentials: "include",
    headers: { "X-Requested-With": "rumo" },
  })
    .then((response) => response.status === 204)
    .catch(() => false)
    .finally(() => {
      activeRenewal = undefined;
    });
  lastRenewal = activeRenewal;
  return activeRenewal;
}

/**
 * Chama a API e renova a sessão vencida. Se uma leitura continua sem sessão, avisa a tela (#348). Gravação
 * fica de fora: o erro aparece no formulário, e a pessoa não perde o que digitou.
 */
export async function fetchWithSession(path: string, init: RequestInit): Promise<Response> {
  const screen = typeof window === "undefined" ? null : window.location.pathname;
  const response = await fetchRenewing(path, init);
  if (response.status === 401 && screen !== null && (init.method ?? "GET") === "GET")
    reportSignedOut(screen);
  return response;
}

/** Repete uma chamada depois que o guard rejeita o token de acesso por expiração. */
async function fetchRenewing(path: string, init: RequestInit): Promise<Response> {
  const previousRenewal = lastRenewal;
  const renewalInProgress = activeRenewal;
  const response = await fetch(path, init);
  if (response.status !== 401) return response;

  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string } | null;
  if (body?.code !== "session_expired") return response;

  // A renovação pode terminar antes de chegar a resposta de outra chamada concorrente.
  const renewal = lastRenewal !== previousRenewal ? lastRenewal : renewalInProgress;
  if (!(await (renewal ?? renewSession()))) return response;
  return fetch(path, init);
}
