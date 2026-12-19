// Cliente do painel interno (M7-04), pelas rotas de docs/PAINEL-ADMIN.md. Fala com a API pelo próprio endereço
// (/api/*), como o login do app. O cookie do painel (`rumo_admin`) é só dele: não usa a renovação do app.
// Em produção é sempre a API. Fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória que nunca pode ir
// para produção (aceita 000000 e não cria sessão).
import { adminCopy as text } from "./copy";

export type AdminNextStep = "second_factor_setup" | "second_factor";

export interface AdminMe {
  /** Mascarado pela API (RNF-SEG-40). */
  email: string;
  sessionExpiresAt: string;
}

export type AdminFailure = { ok: false; code: string; message: string; retryAfter?: number };
export type AdminResult<T> = ({ ok: true } & T) | AdminFailure;

export interface AdminClient {
  readonly mock: boolean;
  requestCode(email: string): Promise<AdminResult<object>>;
  login(email: string, code: string): Promise<AdminResult<{ nextStep: AdminNextStep }>>;
  /** A única resposta que leva o segredo. Fica só na memória da tela. */
  setup(setupCode: string): Promise<AdminResult<{ secret: string; otpauthUrl: string }>>;
  confirm(code: string): Promise<AdminResult<object>>;
  verify(code: string): Promise<AdminResult<object>>;
  /** `me: null` quando não há sessão completa do painel. */
  me(): Promise<AdminResult<{ me: AdminMe | null }>>;
  revealEmail(): Promise<AdminResult<{ email: string }>>;
  logout(): Promise<AdminResult<object>>;
}

/** Erros que querem dizer "entre de novo" (docs/PAINEL-ADMIN.md). */
export const sessionLost = new Set([
  "unauthenticated",
  "session_expired",
  "session_revoked",
  "second_factor_required",
]);

async function send(path: string, body?: unknown, method = "POST"): Promise<Response | null> {
  try {
    return await fetch(`/api/v1${path}`, {
      method,
      credentials: "include",
      cache: "no-store",
      headers: {
        // Contra CSRF: sem este cabeçalho a API responde 403.
        "X-Requested-With": "rumo",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

async function failure(response: Response | null): Promise<AdminFailure> {
  if (!response) return { ok: false, code: "network_error", message: text.unexpected };
  const data = (await response.json().catch(() => null)) as {
    code?: unknown;
    message?: unknown;
  } | null;
  const retry = Number(response.headers.get("Retry-After"));
  return {
    ok: false,
    code: typeof data?.code === "string" ? data.code : "unexpected_error",
    message: typeof data?.message === "string" ? data.message : text.unexpected,
    ...(Number.isFinite(retry) && retry > 0 ? { retryAfter: retry } : {}),
  };
}

async function json<T>(response: Response | null, status: number): Promise<AdminResult<T>> {
  if (response?.status !== status) return failure(response);
  const data = (await response.json().catch(() => null)) as T | null;
  return data === null
    ? { ok: false, code: "unexpected_error", message: text.unexpected }
    : { ok: true, ...data };
}

async function empty(response: Response | null, status = 204): Promise<AdminResult<object>> {
  return response?.status === status ? { ok: true } : failure(response);
}

export const httpAdminClient: AdminClient = {
  mock: false,
  requestCode: async (email) => empty(await send("/auth/code", { email }), 202),
  login: async (email, code) => json(await send("/admin/login", { email, code }), 200),
  setup: async (setupCode) => json(await send("/admin/second-factor/setup", { setupCode }), 200),
  confirm: async (code) => empty(await send("/admin/second-factor/confirm", { code })),
  verify: async (code) => empty(await send("/admin/second-factor", { code })),
  async me() {
    const response = await send("/admin/me", undefined, "GET");
    if (response?.status === 401 || response?.status === 403) {
      const lost = await failure(response);
      return sessionLost.has(lost.code) ? { ok: true, me: null } : lost;
    }
    const result = await json<AdminMe>(response, 200);
    return result.ok
      ? { ok: true, me: { email: result.email, sessionExpiresAt: result.sessionExpiresAt } }
      : result;
  },
  revealEmail: async () => json(await send("/admin/me/email/reveal"), 200),
  logout: async () => empty(await send("/admin/logout")),
};

export const mockCode = "000000";
export const mockSetupCode = "TESTE-CADASTRO";
const mockSecret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";

export function createMockAdminClient(): AdminClient {
  let email = "";
  let step: "none" | AdminNextStep | "setup_started" | "inside" = "none";
  const fail = (code: string, message: string): AdminFailure => ({ ok: false, code, message });
  const invalidCode = () => fail("invalid_code", "Código errado. Confira e tente de novo.");
  const masked = () => `${email.slice(0, 1)}***${email.slice(email.lastIndexOf("@"))}`;
  return {
    mock: true,
    requestCode: async () => ({ ok: true }),
    async login(typed, code) {
      if (code !== mockCode) return invalidCode();
      email = typed.trim().toLowerCase();
      const nextStep: AdminNextStep = email.startsWith("novo")
        ? "second_factor_setup"
        : "second_factor";
      step = nextStep;
      return { ok: true, nextStep };
    },
    async setup(setupCode) {
      if (step !== "second_factor_setup" && step !== "setup_started")
        return fail("unauthenticated", text.sessionEnded);
      if (setupCode.trim().toUpperCase() !== mockSetupCode)
        return fail("invalid_setup_code", "Código de cadastro errado ou vencido.");
      step = "setup_started";
      const account = encodeURIComponent(`Rumo:${email}`);
      return {
        ok: true,
        secret: mockSecret,
        otpauthUrl: `otpauth://totp/${account}?secret=${mockSecret}&issuer=Rumo`,
      };
    },
    async confirm(code) {
      if (step !== "setup_started") return fail("second_factor_setup_required", text.sessionEnded);
      if (code !== mockCode) return invalidCode();
      step = "inside";
      return { ok: true };
    },
    async verify(code) {
      if (step !== "second_factor") return fail("unauthenticated", text.sessionEnded);
      if (code !== mockCode) return invalidCode();
      step = "inside";
      return { ok: true };
    },
    async me() {
      if (step !== "inside") return { ok: true, me: null };
      const expires = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
      return { ok: true, me: { email: masked(), sessionExpiresAt: expires } };
    },
    async revealEmail() {
      return step === "inside" ? { ok: true, email } : fail("unauthenticated", text.sessionEnded);
    },
    async logout() {
      step = "none";
      return { ok: true };
    },
  };
}

export function adminClient(): AdminClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpAdminClient : createMockAdminClient();
}
