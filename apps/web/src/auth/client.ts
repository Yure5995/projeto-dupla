import {
  RequestCodeResponse,
  User,
  VerifyCodeResponse,
  type SignupInput,
  type UserView,
} from "@rumo/tipos";
import { reportSignedIn } from "./session-events";

// Cliente do login do docs/CONTRATO-LOGIN.md (M0-09).
// A web chama a API de verdade pelo próprio endereço (/api/*), que o Next repassa para a API (ver next.config.ts).
// Em produção é sempre a API. Fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa o mock da seção 7 do contrato,
// que não precisa de backend (o mock aceita 000000 e não cria sessão, então nunca pode ir para produção).

export type AuthFailure = {
  ok: false;
  code: string;
  message: string;
  // Segundos até poder tentar de novo, quando a API manda Retry-After.
  retryAfter?: number;
};
export type AuthResult<T> = ({ ok: true } & T) | AuthFailure;

export type VerifyInput = { email: string; code: string; rememberDevice: boolean };
type Entered = { user: UserView; isNewUser: boolean };

export interface AuthClient {
  readonly mock: boolean;
  requestCode(email: string): Promise<AuthResult<{ resendInSeconds: number }>>;
  /** Conta nova dá `consent_required`: o código é gasto e a API deixa um passe de 24 horas (M7-28). */
  verify(input: VerifyInput): Promise<AuthResult<Entered>>;
  /** Termina o cadastro com o passe, que o navegador manda sozinho num cookie. */
  signup(input: SignupInput): Promise<AuthResult<Entered>>;
  currentUser(): Promise<AuthResult<{ user: UserView | null }>>;
  logout(): Promise<AuthResult<object>>;
}

export const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

export async function call(
  path: string,
  body?: unknown,
  method = "POST",
): Promise<Response | null> {
  try {
    return await fetch(path, {
      method,
      credentials: "include",
      cache: "no-store",
      headers: {
        // Contra CSRF: sem este cabeçalho a API responde 403 (contrato, seção 4).
        "X-Requested-With": "rumo",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? null : JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

export async function failure(response: Response | null): Promise<AuthFailure> {
  if (!response) return { ok: false, code: "network_error", message: unexpected };
  const data = (await response.json().catch(() => null)) as {
    code?: unknown;
    message?: unknown;
  } | null;
  const retry = Number(response.headers.get("Retry-After"));
  return {
    ok: false,
    code: typeof data?.code === "string" ? data.code : "unexpected_error",
    message: typeof data?.message === "string" ? data.message : unexpected,
    ...(Number.isFinite(retry) && retry > 0 ? { retryAfter: retry } : {}),
  };
}

async function enter(path: string, input: VerifyInput | SignupInput): Promise<AuthResult<Entered>> {
  const response = await call(path, input);
  if (response?.status !== 200) return failure(response);
  const parsed = VerifyCodeResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { ok: false, code: "unexpected_error", message: unexpected };
  return { ok: true, ...parsed.data };
}

export const httpAuthClient: AuthClient = {
  mock: false,
  async requestCode(email) {
    const response = await call("/api/v1/auth/code", { email });
    if (response?.status !== 202) return failure(response);
    const parsed = RequestCodeResponse.safeParse(await response.json().catch(() => null));
    if (!parsed.success) return { ok: false, code: "unexpected_error", message: unexpected };
    return { ok: true, resendInSeconds: parsed.data.resendInSeconds };
  },
  verify: (input) => enter("/api/v1/auth/verify", input),
  signup: (input) => enter("/api/v1/auth/signup", input),
  async currentUser() {
    let response = await call("/api/v1/me", undefined, "GET");
    if (response?.status === 401) {
      const refresh = await call("/api/v1/auth/refresh");
      if (refresh?.status === 401) return { ok: true, user: null };
      if (refresh?.status !== 204) return failure(refresh);
      response = await call("/api/v1/me", undefined, "GET");
      if (response?.status === 401) return { ok: true, user: null };
    }
    if (response?.status !== 200) return failure(response);
    const parsed = User.safeParse(await response.json().catch(() => null));
    return parsed.success
      ? { ok: true, user: parsed.data }
      : { ok: false, code: "unexpected_error", message: unexpected };
  },
  async logout() {
    const response = await call("/api/v1/auth/logout");
    return response?.status === 204 ? { ok: true } : failure(response);
  },
};

// Mock da seção 7 do contrato: as mesmas regras viraram os testes da API no M0-07.
export const mockCode = "000000";
const expiredCode = "999999";
// CPF fictício que o mock recusa, como a API faz com um CPF que não pode abrir conta.
export const mockRefusedCpf = "12345678909";
// No mock, entrar com um e-mail que começa com "antigo" simula a conta criada antes do CPF no cadastro.
export const mockOldAccountKey = "rumo_mock_old_account";
const attemptLimit = 5;
// Faz o papel do cookie do passe: precisa sobreviver a sair para ler os termos e a recarregar a página.
const mockPassKey = "rumo_mock_signup_pass";
type MockPass = { email: string; expiresAt: number; attempts: number };

export function createMockAuthClient(): AuthClient {
  const attempts = new Map<string, number>();
  const fail = (code: string, message: string, retryAfter?: number): AuthFailure => ({
    ok: false,
    code,
    message,
    ...(retryAfter ? { retryAfter } : {}),
  });
  const enterAs = (email: string, isNewUser: boolean): { ok: true } & Entered => {
    if (email.startsWith("antigo")) sessionStorage.setItem(mockOldAccountKey, "1");
    else sessionStorage.removeItem(mockOldAccountKey);
    return {
      ok: true,
      isNewUser,
      user: {
        id: "00000000-0000-4000-8000-000000000000",
        email,
        createdAt: "2026-12-15T12:00:00.000Z",
      },
    };
  };
  const savePass = (pass: MockPass) => sessionStorage.setItem(mockPassKey, JSON.stringify(pass));

  return {
    mock: true,
    async requestCode(email) {
      if (email.startsWith("limite")) {
        return fail("too_many_requests", "Muitos pedidos. Espere um pouco e tente de novo.", 30);
      }
      attempts.set(email, 0);
      return { ok: true, resendInSeconds: 60 };
    },
    async verify({ email, code }) {
      const used = attempts.get(email) ?? 0;
      if (used >= attemptLimit) {
        return fail("too_many_attempts", "Muitas tentativas. Peça um novo código.");
      }
      if (code === expiredCode) return fail("code_expired", "O código venceu. Peça um novo.");
      if (code !== mockCode) {
        attempts.set(email, used + 1);
        return used + 1 >= attemptLimit
          ? fail("too_many_attempts", "Muitas tentativas. Peça um novo código.")
          : fail("invalid_code", "Código errado. Confira e tente de novo.");
      }
      attempts.delete(email);
      if (email.startsWith("novo")) {
        savePass({ email, expiresAt: Date.now() + 24 * 60 * 60_000, attempts: 0 });
        return fail("consent_required", "Para criar a conta, aceite os termos.");
      }
      return enterAs(email, false);
    },
    async signup({ email, cpf }) {
      const pass = JSON.parse(sessionStorage.getItem(mockPassKey) ?? "null") as MockPass | null;
      if (!pass || pass.email !== email || pass.expiresAt <= Date.now()) {
        return fail(
          "signup_expired",
          "Este cadastro não vale mais. Peça um novo código para continuar.",
        );
      }
      if (cpf === mockRefusedCpf || pass.attempts >= attemptLimit) {
        savePass({ ...pass, attempts: pass.attempts + 1 });
        return pass.attempts + 1 >= attemptLimit
          ? fail("too_many_attempts", "Muitas tentativas. Peça um novo código.")
          : fail(
              "signup_refused",
              "Não deu para criar a conta com esses dados. Confira o CPF e tente de novo. Se continuar, fale com o suporte.",
            );
      }
      sessionStorage.removeItem(mockPassKey);
      return enterAs(email, true);
    },
    async currentUser() {
      return { ok: true, user: null };
    },
    async logout() {
      sessionStorage.removeItem(mockOldAccountKey);
      return { ok: true };
    },
  };
}

export function authClient(): AuthClient {
  const usaApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  const client = usaApi ? httpAuthClient : createMockAuthClient();
  const reporting =
    <T>(enterWith: (input: T) => Promise<AuthResult<Entered>>) =>
    async (input: T) => {
      const result = await enterWith(input);
      if (result.ok) reportSignedIn();
      return result;
    };
  return { ...client, verify: reporting(client.verify), signup: reporting(client.signup) };
}
