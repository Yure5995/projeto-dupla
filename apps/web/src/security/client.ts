// Cliente da tela de segurança (M2-19). Usa só rotas que já existem (docs/CONTRATO-LOGIN.md, seção 2):
// aparelhos (`/v1/auth/sessions`, M0-08) e troca de e-mail (`/v1/me/email-change`, M0-10).
// Em produção é sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import { fetchWithSession } from "../auth/session-fetch";
import { securityCopy } from "./copy";

export interface DeviceView {
  id: string;
  /** Nome curto que a API monta, ex.: "Chrome no Mac". */
  device: string;
  createdAt: string;
  lastUsedAt: string;
  /** O aparelho que está usando a tela agora. */
  current: boolean;
}

export interface EmailChangeView {
  newEmail: string;
  status: "awaiting_codes" | "scheduled";
  effectiveAt: string | null;
}

/** Como o resto da web, mas com o `code` do erro: a tela decide o que fazer por ele (contrato, seção 3). */
export type SecurityResult<T> =
  { ok: true; value: T } | { ok: false; code: string; message: string };

export interface SecurityClient {
  readonly mock: boolean;
  devices(): Promise<SecurityResult<DeviceView[]>>;
  signOutDevice(id: string): Promise<SecurityResult<null>>;
  signOutAll(): Promise<SecurityResult<null>>;
  emailChange(): Promise<SecurityResult<EmailChangeView | null>>;
  requestEmailChange(newEmail: string): Promise<SecurityResult<{ expiresInSeconds: number }>>;
  confirmEmailChange(
    oldCode: string,
    newCode: string,
  ): Promise<SecurityResult<{ effectiveAt: string }>>;
  cancelEmailChange(): Promise<SecurityResult<null>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

async function call<T>(method: string, path: string, body?: unknown): Promise<SecurityResult<T>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1${path}`, {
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
    return { ok: false, code: "network_error", message: unexpected };
  }
  if (response.status === 204) return { ok: true, value: null as T };
  const data = (await response.json().catch(() => null)) as {
    code?: unknown;
    message?: unknown;
  } | null;
  if (!response.ok) {
    return {
      ok: false,
      code: typeof data?.code === "string" ? data.code : "unexpected_error",
      message: typeof data?.message === "string" ? data.message : unexpected,
    };
  }
  return { ok: true, value: data as T };
}

export const httpSecurityClient: SecurityClient = {
  mock: false,
  async devices() {
    const result = await call<{ items: DeviceView[] }>("GET", "/auth/sessions");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  signOutDevice: (id) => call<null>("DELETE", `/auth/sessions/${encodeURIComponent(id)}`),
  signOutAll: () => call<null>("DELETE", "/auth/sessions"),
  async emailChange() {
    const result = await call<{ item: EmailChangeView | null }>("GET", "/me/email-change");
    return result.ok ? { ok: true, value: result.value.item } : result;
  },
  requestEmailChange: (newEmail) =>
    call<{ expiresInSeconds: number }>("POST", "/me/email-change", { newEmail }),
  confirmEmailChange: (oldCode, newCode) =>
    call<{ effectiveAt: string }>("POST", "/me/email-change/confirm", { oldCode, newCode }),
  cancelEmailChange: () => call<null>("DELETE", "/me/email-change"),
};

// Mock: mesmas regras do contrato, com os mesmos códigos do mock do login.
export const mockCode = "000000";
const expiredCode = "999999";
const mockEmail = "ana@exemplo.com";
const attemptLimit = 5;
const hour = 3_600_000;

/** Mock em memória. Some ao recarregar a página. */
export function createMockSecurityClient(now = () => Date.now()): SecurityClient {
  const errors = securityCopy.mockErrors;
  const fail = (code: string, message: string) => ({ ok: false as const, code, message });
  const ago = (hours: number) => new Date(now() - hours * hour).toISOString();

  let devices: DeviceView[] = [
    { id: "s-1", device: "Chrome no Mac", createdAt: ago(72), lastUsedAt: ago(0), current: true },
    {
      id: "s-2",
      device: "Safari no iPhone",
      createdAt: ago(240),
      lastUsedAt: ago(5),
      current: false,
    },
    {
      id: "s-3",
      device: "Firefox no Windows",
      createdAt: ago(500),
      lastUsedAt: ago(170),
      current: false,
    },
  ];
  let change: EmailChangeView | null = null;
  let attempts = 0;

  return {
    mock: true,
    async devices() {
      return { ok: true, value: devices };
    },
    async signOutDevice(id) {
      if (!devices.some((d) => d.id === id)) return fail("not_found", errors.sessionNotFound);
      devices = devices.filter((d) => d.id !== id);
      return { ok: true, value: null };
    },
    async signOutAll() {
      devices = [];
      return { ok: true, value: null };
    },
    async emailChange() {
      return { ok: true, value: change };
    },
    async requestEmailChange(newEmail) {
      if (newEmail.trim().toLowerCase() === mockEmail) return fail("same_email", errors.sameEmail);
      if (change?.status === "scheduled") {
        return fail("email_change_pending", errors.emailChangePending);
      }
      change = { newEmail: newEmail.trim(), status: "awaiting_codes", effectiveAt: null };
      attempts = 0;
      return { ok: true, value: { expiresInSeconds: 600 } };
    },
    async confirmEmailChange(oldCode, newCode) {
      if (change?.status !== "awaiting_codes") {
        return fail("not_found", errors.emailChangeNotFound);
      }
      if (attempts >= attemptLimit) return fail("too_many_attempts", errors.tooManyAttempts);
      if (oldCode === expiredCode || newCode === expiredCode) {
        return fail("code_expired", errors.codeExpired);
      }
      if (oldCode !== mockCode || newCode !== mockCode) {
        attempts += 1;
        return attempts >= attemptLimit
          ? fail("too_many_attempts", errors.tooManyAttempts)
          : fail("invalid_code", errors.invalidCode);
      }
      const effectiveAt = new Date(now() + 24 * hour).toISOString();
      change = { ...change, status: "scheduled", effectiveAt };
      return { ok: true, value: { effectiveAt } };
    },
    async cancelEmailChange() {
      if (!change) return fail("not_found", errors.emailChangeNotFound);
      change = null;
      return { ok: true, value: null };
    },
  };
}

export function securityClient(): SecurityClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpSecurityClient : createMockSecurityClient();
}
