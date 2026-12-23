// Etapa do login guardada enquanto a pessoa lê os termos ou recarrega a página (cadastro em andamento).
// Fica no `sessionStorage`: só nesta aba, e some ao fechá-la. Vale só o tempo do código (10 minutos)
// e é apagada ao entrar ou ao escolher outro e-mail.

type Saved = { email: string; remember: boolean; code: string | null; expiresAt: number };

const key = "rumo.login.v1";
const CODE_TTL_MS = 10 * 60_000;

function write(saved: Saved): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(saved));
  } catch {
    // Sem acesso ao armazenamento, o login segue só na memória, como antes.
  }
}

/** Código enviado: guarda o e-mail e recomeça o prazo. */
export function saveCodeSent(email: string, remember: boolean): void {
  write({ email, remember, code: null, expiresAt: Date.now() + CODE_TTL_MS });
}

/** Código certo de conta nova: falta só o aceite. O prazo continua o do envio. */
export function saveConsentStep(code: string): void {
  const saved = readLogin();
  if (saved) write({ ...saved, code });
}

export function clearLogin(): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Sem acesso ao armazenamento, não há nada para apagar.
  }
}

/** Lê a etapa guardada. Vencida ou estragada é apagada, e o login começa do e-mail. */
export function readLogin(): Saved | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw === null) return null;
    const saved = JSON.parse(raw) as Partial<Saved> | null;
    if (
      saved &&
      typeof saved.email === "string" &&
      typeof saved.remember === "boolean" &&
      (saved.code === null || typeof saved.code === "string") &&
      typeof saved.expiresAt === "number" &&
      saved.expiresAt > Date.now()
    ) {
      return saved as Saved;
    }
  } catch {
    // Texto estragado: apaga abaixo.
  }
  clearLogin();
  return null;
}
