import "reflect-metadata";

import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AppModule } from "../src/app.module";
import { AccessTokens } from "../src/auth/access-tokens";
import { readEnv } from "../src/config/env";
import { PrismaService } from "../src/database/prisma.service";
import { Mailer, MemoryMailer } from "../src/mail/mailer";
import { setupApp } from "../src/setup-app";
import { freshCpf } from "./support/cpf";

// M0-08: sessões, renovação com troca a cada uso, sair e "sair de todos" (docs/CONTRATO-LOGIN.md).

const CONSENT = { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true };
const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

let n = 0;
const freshEmail = () => `sessao${++n}-${Date.now()}@exemplo.com`;
const freshIp = () => `10.9.${Math.floor(++n / 250)}.${n % 250}`;

type Jar = Record<string, string>;

/** Lê os Set-Cookie da resposta. Cookie apagado vira "". */
function cookiesOf(res: request.Response): Jar {
  const raw = res.headers["set-cookie"] as unknown as string[] | undefined;
  const jar: Jar = {};
  for (const line of raw ?? []) {
    const [pair] = line.split(";");
    const [name, ...value] = pair!.split("=");
    jar[name!] = value.join("=");
  }
  return jar;
}

function rawCookie(res: request.Response, name: string): string | undefined {
  const raw = res.headers["set-cookie"] as unknown as string[] | undefined;
  return raw?.find((l) => l.startsWith(`${name}=`));
}

const cookieHeader = (jar: Jar) =>
  Object.entries(jar)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");

describe("sessões (M0-08)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailer: MemoryMailer;
  let tokens: AccessTokens;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    setupApp(app, readEnv());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    mailer = moduleRef.get(Mailer) as MemoryMailer;
    tokens = moduleRef.get(AccessTokens);
  });
  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const post = (url: string, jar: Jar = {}) =>
    http()
      .post(url)
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .set("Cookie", cookieHeader(jar));
  const get = (url: string, jar: Jar) => http().get(url).set("Cookie", cookieHeader(jar));
  const del = (url: string, jar: Jar) =>
    http().delete(url).set("X-Requested-With", "rumo").set("Cookie", cookieHeader(jar));

  /** Faz o login completo e devolve a resposta do verify. */
  async function login(
    email: string,
    opts: { remember?: boolean; ua?: string; mobile?: boolean; consent?: boolean } = {},
  ) {
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await post("/v1/auth/code").send({ email }).expect(202);
    let req = post("/v1/auth/verify").set("User-Agent", opts.ua ?? CHROME_WINDOWS);
    if (opts.mobile) req = req.set("X-Client", "mobile");
    const r = await req.send({
      email,
      code: mailer.lastCodeFor(email),
      rememberDevice: opts.remember ?? true,
      ...(opts.consent === false ? {} : { consent: CONSENT, cpf: freshCpf() }),
    });
    expect(r.status).toBe(200);
    return r;
  }

  it("o verify entrega os dois cookies com os atributos do contrato", async () => {
    const r = await login(freshEmail());
    const access = rawCookie(r, "rumo_access")!;
    const refresh = rawCookie(r, "rumo_refresh")!;
    for (const c of [access, refresh]) {
      expect(c).toMatch(/HttpOnly/);
      expect(c).toMatch(/SameSite=Lax/);
      expect(c).toMatch(/Max-Age=\d+/);
    }
    expect(access).toMatch(/Path=\/(;|$)/);
    expect(refresh).toMatch(/Path=\/v1\/auth/);
    // Tokens só nos cookies, nunca no corpo da web (RNF-SEG-21).
    expect(Object.keys(r.body).sort()).toEqual(["isNewUser", "user"]);
  });

  it("sem 'lembrar este aparelho', os cookies somem ao fechar o navegador", async () => {
    const r = await login(freshEmail(), { remember: false });
    expect(rawCookie(r, "rumo_access")).not.toMatch(/Max-Age/);
    expect(rawCookie(r, "rumo_refresh")).not.toMatch(/Max-Age/);
  });

  it("GET /v1/me com o cookie devolve a conta; sem ele, 401 unauthenticated", async () => {
    const email = freshEmail();
    const r = await login(email);
    const me = await get("/v1/me", cookiesOf(r));
    expect(me.status).toBe(200);
    expect(me.body).toEqual(r.body.user);

    const anon = await http().get("/v1/me");
    expect(anon.status).toBe(401);
    expect(anon.body.code).toBe("unauthenticated");

    const forged = await get("/v1/me", { rumo_access: "v1.abc.def" });
    expect(forged.body.code).toBe("unauthenticated");
  });

  it("token de acesso vencido dá session_expired, e o refresh resolve", async () => {
    const r = await login(freshEmail());
    const jar = cookiesOf(r);
    const ok = tokens.verify(jar.rumo_access!);
    if (!ok.ok) throw new Error("token inválido");
    const old = tokens.sign(ok.claims.sid, ok.claims.uid, Date.now() - 16 * 60_000).token;

    const expired = await get("/v1/me", { ...jar, rumo_access: old });
    expect(expired.status).toBe(401);
    expect(expired.body.code).toBe("session_expired");

    const refreshed = await post("/v1/auth/refresh", jar);
    expect(refreshed.status).toBe(204);
    const next = cookiesOf(refreshed);
    expect(next.rumo_access).toBeTruthy();
    expect(next.rumo_refresh).toBeTruthy();
    expect(next.rumo_refresh).not.toBe(jar.rumo_refresh);
    expect((await get("/v1/me", next)).status).toBe(200);
  });

  it("refresh antigo reutilizado derruba a sessão inteira (session_revoked)", async () => {
    const r = await login(freshEmail());
    const first = cookiesOf(r);
    const second = cookiesOf(await post("/v1/auth/refresh", first).expect(204));

    // Passou a folga de 10 s: o token antigo aparece de novo, como se tivesse sido roubado.
    await prisma.refreshToken.updateMany({
      where: { usedAt: { not: null } },
      data: { usedAt: new Date(Date.now() - 60_000) },
    });
    const reuse = await post("/v1/auth/refresh", first);
    expect(reuse.status).toBe(401);
    expect(reuse.body.code).toBe("session_revoked");
    expect(cookiesOf(reuse).rumo_refresh).toBe("");

    // Quem tinha o token novo também caiu.
    const thief = await post("/v1/auth/refresh", second);
    expect(thief.body.code).toBe("session_revoked");
    const me = await get("/v1/me", second);
    expect(me.body.code).toBe("session_revoked");
  });

  it("duas abas renovando juntas não derrubam a sessão", async () => {
    const r = await login(freshEmail());
    const jar = cookiesOf(r);
    const a = await post("/v1/auth/refresh", jar);
    const b = await post("/v1/auth/refresh", jar);
    expect(a.status).toBe(204);
    expect(b.status).toBe(204);
    expect(cookiesOf(b).rumo_refresh).toBeUndefined();
    expect((await get("/v1/me", cookiesOf(a))).status).toBe(200);
  });

  it("refresh sem cookie ou com token desconhecido dá session_expired", async () => {
    expect((await post("/v1/auth/refresh")).body.code).toBe("session_expired");
    expect((await post("/v1/auth/refresh", { rumo_refresh: "qualquer" })).body.code).toBe(
      "session_expired",
    );
  });

  it("logout encerra a sessão, apaga os cookies e responde 204 mesmo sem sessão", async () => {
    const r = await login(freshEmail());
    const jar = cookiesOf(r);
    const out = await post("/v1/auth/logout", jar);
    expect(out.status).toBe(204);
    expect(cookiesOf(out)).toEqual({ rumo_access: "", rumo_refresh: "" });
    expect((await get("/v1/me", jar)).body.code).toBe("session_revoked");
    expect((await post("/v1/auth/refresh", jar)).body.code).toBe("session_revoked");

    expect((await post("/v1/auth/logout")).status).toBe(204);
  });

  it("lista os aparelhos, marca o atual e sai de um deles", async () => {
    const email = freshEmail();
    const pc = cookiesOf(await login(email, { ua: CHROME_WINDOWS }));
    const phone = cookiesOf(await login(email, { ua: SAFARI_IPHONE, consent: false }));

    const list = await get("/v1/auth/sessions", pc);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(2);
    const current = list.body.items.find((s: { current: boolean }) => s.current);
    const other = list.body.items.find((s: { current: boolean }) => !s.current);
    expect(current.device).toBe("Chrome no Windows");
    expect(other.device).toBe("Safari no iPhone");

    await del(`/v1/auth/sessions/${other.id}`, pc).expect(204);
    expect((await get("/v1/me", phone)).body.code).toBe("session_revoked");
    expect((await get("/v1/auth/sessions", pc)).body.items).toHaveLength(1);
  });

  it("outra pessoa não vê nem derruba as minhas sessões (404)", async () => {
    const mine = cookiesOf(await login(freshEmail()));
    const theirs = cookiesOf(await login(freshEmail()));
    const [mySession] = (await get("/v1/auth/sessions", mine)).body.items;

    const list = await get("/v1/auth/sessions", theirs);
    expect(list.body.items.map((s: { id: string }) => s.id)).not.toContain(mySession.id);

    const attempt = await del(`/v1/auth/sessions/${mySession.id}`, theirs);
    expect(attempt.status).toBe(404);
    expect(attempt.body.code).toBe("not_found");
    expect((await get("/v1/me", mine)).status).toBe(200);
  });

  it("sair de todos derruba todos os aparelhos, este também", async () => {
    const email = freshEmail();
    const pc = cookiesOf(await login(email));
    const phone = cookiesOf(await login(email, { ua: SAFARI_IPHONE, consent: false }));
    const out = await del("/v1/auth/sessions", pc);
    expect(out.status).toBe(204);
    expect(cookiesOf(out).rumo_access).toBe("");
    expect((await get("/v1/me", pc)).body.code).toBe("session_revoked");
    expect((await get("/v1/me", phone)).body.code).toBe("session_revoked");
  });

  it("avisa por e-mail quando a conta entra num aparelho novo", async () => {
    const email = freshEmail();
    await login(email, { ua: CHROME_WINDOWS });
    expect(mailer.notices.filter((m) => m.to === email)).toHaveLength(0);

    await login(email, { ua: CHROME_WINDOWS, consent: false });
    expect(mailer.notices.filter((m) => m.to === email)).toHaveLength(0);

    await login(email, { ua: SAFARI_IPHONE, consent: false });
    expect(mailer.notices.filter((m) => m.to === email)).toEqual([
      { to: email, device: "Safari no iPhone" },
    ]);
  });

  it("se o aviso de aparelho novo falhar, a pessoa entra do mesmo jeito", async () => {
    const email = freshEmail();
    await login(email, { ua: CHROME_WINDOWS });
    const original = mailer.sendNewDeviceNotice.bind(mailer);
    mailer.sendNewDeviceNotice = () => Promise.reject(new Error("e-mail fora do ar"));
    try {
      const r = await login(email, { ua: SAFARI_IPHONE, consent: false });
      const jar = cookiesOf(r);
      expect((await get("/v1/me", jar)).status).toBe(200);
    } finally {
      mailer.sendNewDeviceNotice = original;
    }
  });

  it("registra o evento de uso de cadastro e de entrada, sem dados pessoais", async () => {
    const before = await prisma.usageEvent.count({ where: { name: "signup_completed" } });
    const email = freshEmail();
    await login(email);
    await login(email, { consent: false });
    expect(await prisma.usageEvent.count({ where: { name: "signup_completed" } })).toBe(before + 1);
    const last = await prisma.usageEvent.findFirst({
      where: { name: "login_completed" },
      orderBy: { id: "desc" },
    });
    expect(last?.properties).toEqual({ remember_device: true });
  });

  it("sem o cabeçalho X-Requested-With, POST e DELETE dão 403 (CSRF)", async () => {
    const r = await http().post("/v1/auth/code").send({ email: freshEmail() });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("forbidden");
    const jar = cookiesOf(await login(freshEmail()));
    const d = await http().delete("/v1/auth/sessions").set("Cookie", cookieHeader(jar));
    expect(d.status).toBe(403);
    expect((await get("/v1/me", jar)).status).toBe(200);
  });

  it("aplicativo (X-Client: mobile) recebe os tokens no corpo e usa Bearer", async () => {
    const email = freshEmail();
    const r = await login(email, { mobile: true });
    expect(r.headers["set-cookie"]).toBeUndefined();
    expect(r.body.accessToken).toMatch(/^v1\./);
    expect(r.body.refreshToken).toBeTruthy();
    expect(new Date(r.body.accessExpiresAt).getTime()).toBeGreaterThan(Date.now());

    const me = await http().get("/v1/me").set("Authorization", `Bearer ${r.body.accessToken}`);
    expect(me.body.email).toBe(email);

    const refreshed = await http()
      .post("/v1/auth/refresh")
      .set("X-Client", "mobile")
      .send({ refreshToken: r.body.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(r.body.refreshToken);

    await http()
      .post("/v1/auth/logout")
      .set("X-Client", "mobile")
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(204);
    const after = await http()
      .get("/v1/me")
      .set("Authorization", `Bearer ${refreshed.body.accessToken}`);
    expect(after.body.code).toBe("session_revoked");
  });

  it("guarda só o hash do token de renovação", async () => {
    const jar = cookiesOf(await login(freshEmail()));
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM refresh_tokens WHERE encode(token_hash, 'escape') LIKE ${"%" + jar.rumo_refresh + "%"}`;
    expect(Number(rows[0]!.n)).toBe(0);
  });
});
