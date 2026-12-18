let renewal: Promise<boolean> | null = null;
let renewalVersion = 0;

function renewSession(): Promise<boolean> {
  renewal ??= fetch("/api/v1/auth/refresh", {
    method: "POST",
    credentials: "include",
    headers: { "X-Requested-With": "rumo" },
  })
    .then((response) => {
      if (response.status !== 204) return false;
      renewalVersion += 1;
      return true;
    })
    .catch(() => false)
    .finally(() => {
      renewal = null;
    });
  return renewal;
}

/** Repete uma chamada depois que o guard rejeita o token de acesso por expiração. */
export async function fetchWithSession(path: string, init: RequestInit): Promise<Response> {
  const version = renewalVersion;
  const response = await fetch(path, init);
  if (response.status !== 401) return response;

  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string } | null;
  if (body?.code !== "session_expired") return response;
  if (version === renewalVersion && !(await renewSession())) return response;
  return fetch(path, init);
}
