import { todayInSaoPaulo } from "@rumo/motor";
import {
  call,
  createMockAuthClient,
  failure,
  httpAuthClient,
  mockCode,
  unexpected,
  type AuthFailure,
  type AuthResult,
} from "../auth/client";
import { exampleMetrics, parseMetrics, type MetricsReport } from "./metrics-data";

// Cliente do painel interno (docs/PAINEL-ADMIN.md). Como no login do app: em produção é sempre a API; fora dela,
// sem NEXT_PUBLIC_AUTH_API=1, usa dados de exemplo. A sessão do painel não renova: venceu, entra de novo.

export type NextStep = "second_factor_setup" | "second_factor";

/** Quantas turmas (semanas de cadastro, de 1 a 26) e quantos meses (de 1 a 12), contando a atual e o atual. */
export interface MetricsQuery {
  cohorts: number;
  months: number;
}

export interface AdminClient {
  readonly mock: boolean;
  requestCode(email: string): Promise<AuthResult<object>>;
  login(email: string, code: string): Promise<AuthResult<{ nextStep: NextStep }>>;
  /** O segredo só passa por aqui. Quem chama guarda só na memória da tela e nunca no navegador. */
  setup(setupCode: string): Promise<AuthResult<{ secret: string; otpauthUrl: string }>>;
  confirmSetup(code: string): Promise<AuthResult<object>>;
  secondFactor(code: string): Promise<AuthResult<object>>;
  /** O e-mail já vem mascarado da API. */
  me(): Promise<AuthResult<{ email: string }>>;
  revealEmail(): Promise<AuthResult<{ value: string }>>;
  /** Métricas das hipóteses (M7-05): só números somados, sem quem. */
  metrics(query: MetricsQuery): Promise<AuthResult<{ report: MetricsReport }>>;
  logout(): Promise<AuthResult<object>>;
}

/** Erros que dizem que a sessão do painel acabou ou não chegou a abrir. */
const closedSession = new Set([
  "unauthenticated",
  "session_expired",
  "session_revoked",
  "second_factor_required",
]);
export const isSessionClosed = (result: AuthFailure) => closedSession.has(result.code);

const invalid: AuthFailure = { ok: false, code: "unexpected_error", message: unexpected };

async function json<T extends object>(
  path: string,
  body: unknown,
  method: "GET" | "POST",
  accept: (data: Record<string, unknown>) => T | null,
): Promise<AuthResult<T>> {
  const response = await call(`/api/v1/admin${path}`, body, method);
  if (response?.status !== 200) return failure(response);
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const value = data && accept(data);
  return value ? { ok: true, ...value } : invalid;
}

async function empty(path: string, body?: unknown): Promise<AuthResult<object>> {
  const response = await call(`/api/v1/admin${path}`, body);
  return response?.status === 204 ? { ok: true } : failure(response);
}

export const httpAdminClient: AdminClient = {
  mock: false,
  requestCode: (email) => httpAuthClient.requestCode(email),
  login: (email, code) =>
    json("/login", { email, code }, "POST", ({ nextStep }) =>
      nextStep === "second_factor_setup" || nextStep === "second_factor" ? { nextStep } : null,
    ),
  setup: (setupCode) =>
    json("/second-factor/setup", { setupCode }, "POST", ({ secret, otpauthUrl }) =>
      typeof secret === "string" && typeof otpauthUrl === "string" ? { secret, otpauthUrl } : null,
    ),
  confirmSetup: (code) => empty("/second-factor/confirm", { code }),
  secondFactor: (code) => empty("/second-factor", { code }),
  me: () =>
    json("/me", undefined, "GET", ({ email }) => (typeof email === "string" ? { email } : null)),
  revealEmail: () =>
    json("/me/email/reveal", undefined, "POST", ({ email }) =>
      typeof email === "string" ? { value: email } : null,
    ),
  metrics: ({ cohorts, months }) =>
    json(`/metrics?cohorts=${cohorts}&months=${months}`, undefined, "GET", (data) => {
      const report = parseMetrics(data);
      return report ? { report } : null;
    }),
  logout: () => empty("/logout"),
};

/** Dados de exemplo, em memória: some ao recarregar a página. */
export function createMockAdminClient(): AdminClient {
  const auth = createMockAuthClient();
  let email = "";
  let open = false;
  const fail = (code: string, message: string): AuthFailure => ({ ok: false, code, message });
  const ended = () => fail("unauthenticated", "Entre na sua conta para continuar.");
  const secondFactor = async (code: string): Promise<AuthResult<object>> => {
    if (code !== "123456") {
      return fail(
        "invalid_code",
        "Código errado, vencido ou já usado. Espere o próximo no app autenticador.",
      );
    }
    open = true;
    return { ok: true };
  };
  return {
    mock: true,
    requestCode: (value) => auth.requestCode(value),
    async login(value, code) {
      if (code !== mockCode) {
        return fail("invalid_code", "Código errado. Confira e tente de novo.");
      }
      if (value.startsWith("comum")) {
        return fail("admin_only", "Esta área é só para administradores.");
      }
      email = value;
      return {
        ok: true,
        nextStep: value.startsWith("novo") ? "second_factor_setup" : "second_factor",
      };
    },
    async setup(setupCode) {
      if (setupCode.trim().toUpperCase() !== "TESTE") {
        return fail(
          "invalid_setup_code",
          "Código de cadastro errado ou vencido. Peça outro a quem cuida do painel.",
        );
      }
      const secret = "AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHH";
      return {
        ok: true,
        secret,
        otpauthUrl: `otpauth://totp/Rumo%20Painel:teste?secret=${secret}&issuer=Rumo%20Painel`,
      };
    },
    confirmSetup: secondFactor,
    secondFactor,
    async me() {
      return open
        ? { ok: true, email: `${email.slice(0, 1)}***${email.slice(email.lastIndexOf("@"))}` }
        : ended();
    },
    async revealEmail() {
      if (!open) return ended();
      // Simula a auditoria fora do ar: a API dá erro e não revela nada.
      return email.startsWith("erro")
        ? fail("unexpected_error", unexpected)
        : { ok: true, value: email };
    },
    async metrics({ cohorts, months }) {
      if (!open) return ended();
      const now = new Date();
      return {
        ok: true,
        report: exampleMetrics({ cohorts, months, today: todayInSaoPaulo(now), now }),
      };
    },
    async logout() {
      open = false;
      return { ok: true };
    },
  };
}

export function adminClient(): AdminClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpAdminClient : createMockAdminClient();
}
