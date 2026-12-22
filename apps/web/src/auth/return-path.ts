// Para onde voltar depois do login (#348). Vem no endereço (`/entrar?voltar=/contas`) e fica no
// `sessionStorage`, para não se perder quando a pessoa sai para ler os termos e volta ao cadastro.

const key = "rumo.login.return";
const TTL_MS = 30 * 60_000;

/** Só aceita tela deste site: um endereço de fora levaria a pessoa para um site falso depois de entrar. */
export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value?.startsWith("/")) return null;
  const base = "https://rumo.invalid";
  try {
    const url = new URL(value, base);
    if (url.origin !== base || /^\/(entrar|painel|api)(\/|$)/.test(url.pathname)) return null;
    // `new URL("/.//site.com")` deixa o caminho com duas barras, que o navegador lê como outro site.
    return url.pathname.startsWith("//") ? null : url.pathname + url.search;
  } catch {
    return null;
  }
}

export const signInHref = (from: string) => {
  const path = safeReturnPath(from);
  return path ? `/entrar?voltar=${encodeURIComponent(path)}` : "/entrar";
};

export function saveReturnPath(path: string): void {
  try {
    sessionStorage.setItem(key, JSON.stringify({ path, expiresAt: Date.now() + TTL_MS }));
  } catch {
    // Sem armazenamento, só perde a volta de quem saiu da tela de login.
  }
}

/** Lê e apaga: a volta vale uma vez. */
export function takeReturnPath(): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as {
      path?: unknown;
      expiresAt?: unknown;
    } | null;
    sessionStorage.removeItem(key);
    if (typeof saved?.path !== "string" || typeof saved.expiresAt !== "number") return null;
    return saved.expiresAt > Date.now() ? safeReturnPath(saved.path) : null;
  } catch {
    return null;
  }
}
