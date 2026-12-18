import { expect, test } from "@playwright/test";

import { fetchWithSession } from "../src/auth/session-fetch";

// Os e2e das telas usam dados de exemplo e nunca passam pela renovação de sessão.
// Aqui o fetch global vira um falso, que responde cada chamada quando o teste mandar.

const REFRESH = "/api/v1/auth/refresh";

type Call = { path: string; respond: (response: Response) => void };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const expired = () => json(401, { code: "session_expired" });
const ok = () => json(200, { ok: true });

function fakeFetch() {
  const calls: Call[] = [];
  const waiters: (() => void)[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = ((input: RequestInfo | URL) =>
    new Promise<Response>((respond) => {
      calls.push({ path: String(input), respond });
      waiters.splice(0).forEach((wake) => wake());
    })) as typeof fetch;

  /** Espera até existirem `count` chamadas para `path` e devolve a de número `count`. */
  async function nth(path: string, count: number): Promise<Call> {
    for (;;) {
      const matching = calls.filter((call) => call.path === path);
      if (matching.length >= count) return matching[count - 1]!;
      await new Promise<void>((wake) => waiters.push(wake));
    }
  }

  return {
    nth,
    count: (path: string) => calls.filter((call) => call.path === path).length,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

let fake: ReturnType<typeof fakeFetch>;
test.beforeEach(() => {
  fake = fakeFetch();
});
test.afterEach(() => fake.restore());

test("chamadas simultâneas com token vencido fazem uma renovação só", async () => {
  const first = fetchWithSession("/api/v1/a", {});
  const second = fetchWithSession("/api/v1/b", {});

  (await fake.nth("/api/v1/a", 1)).respond(expired());
  (await fake.nth("/api/v1/b", 1)).respond(expired());
  (await fake.nth(REFRESH, 1)).respond(new Response(null, { status: 204 }));
  (await fake.nth("/api/v1/a", 2)).respond(ok());
  (await fake.nth("/api/v1/b", 2)).respond(ok());

  expect((await first).status).toBe(200);
  expect((await second).status).toBe(200);
  expect(fake.count(REFRESH)).toBe(1);
});

test("resposta lenta que chega depois da renovação repete sem renovar de novo", async () => {
  const slow = fetchWithSession("/api/v1/lenta", {});
  const fast = fetchWithSession("/api/v1/rapida", {});

  (await fake.nth("/api/v1/rapida", 1)).respond(expired());
  (await fake.nth(REFRESH, 1)).respond(new Response(null, { status: 204 }));
  (await fake.nth("/api/v1/rapida", 2)).respond(ok());
  expect((await fast).status).toBe(200);

  // A chamada lenta saiu com o token antigo e só agora recebe o 401.
  (await fake.nth("/api/v1/lenta", 1)).respond(expired());
  (await fake.nth("/api/v1/lenta", 2)).respond(ok());

  expect((await slow).status).toBe(200);
  expect(fake.count(REFRESH)).toBe(1);
});

test("renovação recusada devolve o 401 original sem repetir a chamada", async () => {
  const result = fetchWithSession("/api/v1/a", {});

  (await fake.nth("/api/v1/a", 1)).respond(expired());
  (await fake.nth(REFRESH, 1)).respond(json(401, { code: "session_revoked" }));

  const response = await result;
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ code: "session_expired" });
  expect(fake.count("/api/v1/a")).toBe(1);
});

test("sessão revogada não tenta renovar", async () => {
  const result = fetchWithSession("/api/v1/a", {});

  (await fake.nth("/api/v1/a", 1)).respond(json(401, { code: "session_revoked" }));

  const response = await result;
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ code: "session_revoked" });
  expect(fake.count(REFRESH)).toBe(0);
  expect(fake.count("/api/v1/a")).toBe(1);
});
