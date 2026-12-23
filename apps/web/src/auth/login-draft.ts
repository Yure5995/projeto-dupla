// Etapa do login guardada enquanto a pessoa lê os termos ou recarrega a página (cadastro em andamento).
// Fica no `sessionStorage`: só nesta aba, e some ao fechá-la. Esperando o código, vale os 10 minutos dele.
// No aceite, vale as 24 horas do passe que a API dá no lugar do código (M7-28); o passe em si fica num
// cookie que o JavaScript não lê. É apagada ao entrar ou ao escolher outro e-mail.

type Step = "code" | "signup";
type Saved = { email: string; remember: boolean; step: Step; expiresAt: number };

const key = "rumo.login.v1";
const TTL_MS: Record<Step, number> = { code: 10 * 60_000, signup: 24 * 60 * 60_000 };

function write(saved: Saved): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(saved));
  } catch {
    // Sem acesso ao armazenamento, o login segue só na memória, como antes.
  }
}

/** Código enviado: guarda o e-mail e recomeça o prazo. */
export function saveCodeSent(email: string, remember: boolean): void {
  write({ email, remember, step: "code", expiresAt: Date.now() + TTL_MS.code });
}

/** Código certo de conta nova: falta só o CPF e o aceite, com 24 horas para ler os termos. */
export function saveSignupStep(email: string, remember: boolean): void {
  write({ email, remember, step: "signup", expiresAt: Date.now() + TTL_MS.signup });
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
      (saved.step === "code" || saved.step === "signup") &&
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
