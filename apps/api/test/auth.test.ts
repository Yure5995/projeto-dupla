import "reflect-metadata";

import { createHash } from "node:crypto";

import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AppModule } from "../src/app.module";
import { AUTH_LIMITS, type AuthLimits } from "../src/auth/auth-limits";
import { CPF_CONTEXT, EMAIL_CONTEXT } from "../src/auth/auth.constants";
import { isCpfTaken } from "../src/auth/auth.service";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { PrismaService } from "../src/database/prisma.service";
import { Prisma } from "../src/generated/prisma/client";
import { MailDeliveryError, Mailer, MemoryMailer } from "../src/mail/mailer";
import { setupApp } from "../src/setup-app";
import { freshCpf } from "./support/cpf";

// Os mesmos casos do mock da web (docs/CONTRATO-LOGIN.md, seção 7), contra a API de verdade.

const CONSENT = { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true };
let ipCounter = 0;
const freshIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;
let emailCounter = 0;
const freshEmail = (prefix = "pessoa") => `${prefix}${++emailCounter}-${Date.now()}@exemplo.com`;

async function buildApp(limits?: Partial<AuthLimits>) {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (limits) {
    builder.overrideProvider(AUTH_LIMITS).useValue({
      perEmailPerDay: 100,
      perIpPerDay: 100,
      perDayTotal: 100_000,
      ...limits,
    });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  setupApp(app, readEnv());
  await app.init();
  return {
    app,
    prisma: moduleRef.get(PrismaService),
    mailer: moduleRef.get(Mailer) as MemoryMailer,
  };
}

describe("login por código (M0-07)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailer: MemoryMailer;

  beforeAll(async () => {
    ({ app, prisma, mailer } = await buildApp());
  });
  afterAll(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const requestCode = (email: string, ip = freshIp()) =>
    request(server())
      .post("/v1/auth/code")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", ip)
      .send({ email });
  const verify = (body: Record<string, unknown>, ip = freshIp()) =>
    request(server())
      .post("/v1/auth/verify")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", ip)
      .send({ rememberDevice: true, ...body });

  async function signUp(email: string) {
    await requestCode(email).expect(202);
    const r = await verify({
      email,
      code: mailer.lastCodeFor(email),
      consent: CONSENT,
      cpf: freshCpf(),
    });
    expect(r.status).toBe(200);
    return r.body;
  }

  it("pedir código responde igual para conta nova e conta existente", async () => {
    const existing = freshEmail();
    await signUp(existing);
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });

    const a = await requestCode(existing);
    const b = await requestCode(freshEmail("novo"));
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);
    expect(a.body).toEqual({ expiresInSeconds: 600, resendInSeconds: 60 });
  });

  /** Pede o código e confere: conta nova recebe o passe (cookie) no lugar dele. */
  async function startSignup(email: string, extra: Record<string, unknown> = {}) {
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    const r = await verify({ email, code, ...extra });
    expect(r.status).toBe(400);
    return { code, r, cookie: signupCookie(r)!.split(";")[0]! };
  }
  const signupCookie = (r: request.Response) =>
    ((r.headers["set-cookie"] ?? []) as unknown as string[]).find((c) =>
      c.startsWith("rumo_signup="),
    );
  const signup = (body: Record<string, unknown>, cookie = "") =>
    request(server())
      .post("/v1/auth/signup")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .set("Cookie", cookie)
      .send({ rememberDevice: true, consent: CONSENT, cpf: freshCpf(), ...body });

  it("conta nova sem aceite: gasta o código e dá um passe de 24 h num cookie (M7-28)", async () => {
    const email = freshEmail("novo");
    const { code, r, cookie } = await startSignup(email);
    expect(r.body).toEqual({ code: "consent_required", message: expect.any(String) });
    expect(signupCookie(r)).toMatch(/HttpOnly/);
    expect(signupCookie(r)).toMatch(/SameSite=Lax/);
    expect(signupCookie(r)).toMatch(/Path=\/v1\/auth(;|$)/);
    const maxAge = Number(/Max-Age=(\d+)/.exec(signupCookie(r)!)![1]);
    expect(maxAge).toBeGreaterThan(86_300);
    expect(maxAge).toBeLessThanOrEqual(86_400);
    // Passe não é sessão.
    expect((await request(server()).get("/v1/me").set("Cookie", cookie)).status).toBe(401);

    const replay = await verify({ email, code, consent: CONSENT, cpf: freshCpf() });
    expect(replay.body.code).toBe("invalid_code");

    const done = await signup({ email }, cookie);
    expect(done.status).toBe(200);
    expect(done.body.isNewUser).toBe(true);
    expect(done.body.user.email).toBe(email);
    expect(signupCookie(done)).toMatch(/^rumo_signup=;/);
    const consents = await prisma.consent.findMany({ where: { userId: done.body.user.id } });
    expect(consents.map((c) => c.kind).sort()).toEqual(["adult_declaration", "privacy", "terms"]);
    expect(consents.every((c) => c.documentVersion === "2026-12-15")).toBe(true);
  });

  it("ler os termos por 23 horas não perde o cadastro; depois de 24, vence (M7-28)", async () => {
    const slow = freshEmail("devagar");
    const late = freshEmail("atrasada");
    const first = await startSignup(slow);
    const second = await startSignup(late);
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start + 23 * 3_600_000);
      expect((await signup({ email: slow }, first.cookie)).status).toBe(200);
      vi.setSystemTime(start + 24 * 3_600_000 + 60_000);
      expect((await signup({ email: late }, second.cookie)).body.code).toBe("signup_expired");
    } finally {
      vi.useRealTimers();
    }
    expect(await prisma.user.count({ where: { emailHash: hashOf(late) } })).toBe(0);
  });

  const hashOf = (email: string) => FieldCipher.fromEnv(readEnv()).blindIndex(email, EMAIL_CONTEXT);

  it("com aceite e sem CPF dá cpf_required, com o passe também (M2-24)", async () => {
    const email = freshEmail("novo");
    const { r, cookie } = await startSignup(email, { consent: CONSENT });
    expect(r.body.code).toBe("cpf_required");
    expect((await signup({ email }, cookie)).status).toBe(200);
  });

  it("o passe é de uso único e só serve para o e-mail dele", async () => {
    const email = freshEmail("novo");
    const { cookie } = await startSignup(email);
    for (const attempt of [
      signup({ email: freshEmail("outra") }, cookie),
      signup({ email }),
      signup({ email }, "rumo_signup=inventado"),
    ]) {
      const r = await attempt;
      expect(r.status).toBe(400);
      expect(r.body.code).toBe("signup_expired");
    }
    const both = await Promise.all([signup({ email }, cookie), signup({ email }, cookie)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await signup({ email }, cookie)).body.code).toBe("signup_expired");
  });

  it("um código novo aposenta o passe anterior", async () => {
    const email = freshEmail("novo");
    const old = await startSignup(email);
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    const fresh = await startSignup(email);
    expect((await signup({ email }, old.cookie)).body.code).toBe("signup_expired");
    expect((await signup({ email }, fresh.cookie)).status).toBe(200);
  });

  it("se o e-mail ganhou conta nesse meio-tempo, o passe não entra nela", async () => {
    const email = freshEmail("novo");
    const { cookie } = await startSignup(email);
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await signUp(email);
    const r = await signup({ email }, cookie);
    expect(r.body.code).toBe("signup_expired");
    expect(r.headers["set-cookie"]).toBeUndefined();
  });

  it("CPF recusado com o passe: dá para corrigir, e na 5ª recusa ele queima", async () => {
    const cpf = freshCpf();
    const owner = freshEmail("dona");
    const first = await startSignup(owner);
    await signup({ email: owner, cpf }, first.cookie).expect(200);

    const fixed = freshEmail("novo");
    const one = await startSignup(fixed);
    const refused = await signup({ email: fixed, cpf }, one.cookie);
    expect(refused.body.code).toBe("signup_refused");
    expect(refused.headers["set-cookie"]).toBeUndefined();
    expect((await signup({ email: fixed }, one.cookie)).status).toBe(200);

    const list = freshEmail("novo");
    const two = await startSignup(list);
    const codes: string[] = [];
    for (let i = 0; i < 5; i++) {
      codes.push((await signup({ email: list, cpf }, two.cookie)).body.code);
    }
    expect(codes).toEqual([...Array<string>(4).fill("signup_refused"), "too_many_attempts"]);
    expect((await signup({ email: list }, two.cookie)).body.code).toBe("too_many_attempts");
  });

  it("o cadastro com o passe exige aceite, 18 anos e CPF certo, sem gastar o passe", async () => {
    const email = freshEmail("novo");
    const { cookie } = await startSignup(email);
    for (const wrong of [
      { consent: undefined },
      { consent: { ...CONSENT, isAdult: false } },
      { cpf: undefined },
      { cpf: "529.982.247-24" },
    ]) {
      const r = await signup({ email, ...wrong }, cookie);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe("validation_failed");
    }
    expect((await signup({ email }, cookie)).status).toBe(200);
  });

  it("o aplicativo recebe o passe no corpo, sem cookie", async () => {
    const email = freshEmail("app");
    await requestCode(email).expect(202);
    const pending = await verify({ email, code: mailer.lastCodeFor(email) }).set(
      "X-Client",
      "mobile",
    );
    expect(pending.body.code).toBe("consent_required");
    expect(pending.headers["set-cookie"]).toBeUndefined();
    const { signupPass } = pending.body as { signupPass: string };
    // Na web, o passe no corpo não vale: só o cookie.
    expect((await signup({ email, signupPass })).body.code).toBe("signup_expired");
    const done = await signup({ email, signupPass }).set("X-Client", "mobile");
    expect(done.status).toBe(200);
    expect(done.body.accessToken).toEqual(expect.any(String));
    expect(done.headers["set-cookie"]).toBeUndefined();
  });

  it("guarda só o hash do passe, e o vencido sai do banco no próximo cadastro", async () => {
    const email = freshEmail("novo");
    const { cookie } = await startSignup(email);
    const pass = cookie.slice("rumo_signup=".length);
    const dump = JSON.stringify(await prisma.signupPass.findMany(), (_k, v) =>
      v instanceof Uint8Array ? Buffer.from(v).toString("latin1") : v,
    );
    expect(dump).not.toContain(pass);
    expect(dump).not.toContain(email);

    const where = { emailHash: hashOf(email) };
    await prisma.signupPass.update({ where, data: { expiresAt: new Date(Date.now() - 1000) } });
    await startSignup(freshEmail("novo"));
    expect(await prisma.signupPass.count({ where })).toBe(0);
  });

  it("CPF com dígito errado é recusado sem repetir o número na resposta", async () => {
    const email = freshEmail("novo");
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    for (const cpf of ["529.982.247-24", "111.111.111-11", "5299822472", "abc"]) {
      const r = await verify({ email, code, consent: CONSENT, cpf });
      expect(r.status).toBe(400);
      expect(r.body.code).toBe("validation_failed");
      expect(r.body.fields).toEqual([{ field: "cpf", message: "Confira os números do CPF" }]);
      expect(r.text).not.toContain(cpf);
    }
  });

  it("guarda o CPF cifrado, com índice feito com chave, e aceita com pontuação", async () => {
    const email = freshEmail("novo");
    const cpf = freshCpf();
    const typed = cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    const r = await verify({ email, code, consent: CONSENT, cpf: typed });
    expect(r.status).toBe(200);
    expect(r.text).not.toContain(cpf);

    const cipher = FieldCipher.fromEnv(readEnv());
    const row = await prisma.user.findUniqueOrThrow({ where: { id: r.body.user.id } });
    expect(cipher.decrypt(row.cpfCiphertext!, CPF_CONTEXT)).toBe(cpf);
    expect(Buffer.from(row.cpfCiphertext!).toString("latin1")).not.toContain(cpf);
    expect(Buffer.from(row.cpfHash!)).toEqual(Buffer.from(cipher.blindIndex(cpf, CPF_CONTEXT)));
    expect(Buffer.from(row.cpfHash!)).not.toEqual(createHash("sha256").update(cpf).digest());
  });

  it("uma conta por CPF: recusa sem dizer o motivo, sem criar conta, e dá para corrigir", async () => {
    const cpf = freshCpf();
    const first = freshEmail("dona");
    await requestCode(first).expect(202);
    const firstCode = mailer.lastCodeFor(first);
    await verify({ email: first, code: firstCode, consent: CONSENT, cpf }).expect(200);

    const email = freshEmail("novo");
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    const users = await prisma.user.count();
    const refused = await verify({ email, code, consent: CONSENT, cpf });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("signup_refused");
    expect(refused.body.message).not.toMatch(/já|existe|cadastrad|outra conta/i);
    expect(refused.headers["set-cookie"]).toBeUndefined();
    expect(await prisma.user.count()).toBe(users);

    expect((await verify({ email, code, consent: CONSENT, cpf: freshCpf() })).status).toBe(200);
  });

  it("só a colisão no índice do CPF vira recusa de cadastro (M2-24)", () => {
    const p2002 = (meta: Record<string, unknown>) =>
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
        meta,
      });
    const byIndex = (index: string) =>
      p2002({ driverAdapterError: { cause: { constraint: { index } } }, modelName: "User" });
    expect(isCpfTaken(byIndex("users_cpf_hash_key"))).toBe(true);
    expect(isCpfTaken(p2002({ target: ["cpf_hash"] }))).toBe(true);
    expect(isCpfTaken(byIndex("users_email_hash_key"))).toBe(false);
    expect(isCpfTaken(p2002({ target: ["email_hash"] }))).toBe(false);
    expect(isCpfTaken(p2002({}))).toBe(false);
    expect(isCpfTaken(new Error("P2002"))).toBe(false);
  });

  it("testar CPFs com o mesmo código queima o código na 5ª recusa", async () => {
    const cpf = freshCpf();
    const first = freshEmail("dona");
    await requestCode(first).expect(202);
    const firstCode = mailer.lastCodeFor(first);
    await verify({ email: first, code: firstCode, consent: CONSENT, cpf }).expect(200);

    const email = freshEmail("novo");
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    const codes: string[] = [];
    for (let i = 0; i < 5; i++) {
      codes.push((await verify({ email, code, consent: CONSENT, cpf })).body.code);
    }
    expect(codes).toEqual([...Array<string>(4).fill("signup_refused"), "too_many_attempts"]);
    const after = await verify({ email, code, consent: CONSENT, cpf: freshCpf() });
    expect(after.body.code).toBe("too_many_attempts");
  });

  it("dois cadastros ao mesmo tempo com o mesmo CPF: só um entra", async () => {
    const cpf = freshCpf();
    const emails = [freshEmail("corrida"), freshEmail("corrida")];
    for (const email of emails) await requestCode(email).expect(202);
    const results = await Promise.all(
      emails.map((email) =>
        verify({ email, code: mailer.lastCodeFor(email), consent: CONSENT, cpf }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("conta existente entra sem aceite e o e-mail é normalizado", async () => {
    const email = freshEmail();
    const created = await signUp(email);
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });

    await requestCode(`  ${email.toUpperCase()} `).expect(202);
    const r = await verify({ email, code: mailer.lastCodeFor(email) });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ user: created.user, isNewUser: false });
  });

  it("o código é de uso único", async () => {
    const email = freshEmail();
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    await verify({ email, code, consent: CONSENT, cpf: freshCpf() }).expect(200);
    const again = await verify({ email, code });
    expect(again.body.code).toBe("invalid_code");
  });

  it("código errado: invalid_code até a 4ª, na 5ª queima (too_many_attempts)", async () => {
    const email = freshEmail();
    await requestCode(email).expect(202);
    const right = mailer.lastCodeFor(email)!;
    const wrong = right === "000000" ? "111111" : "000000";

    for (let i = 1; i <= 4; i++) {
      const r = await verify({ email, code: wrong });
      expect(r.body.code).toBe("invalid_code");
    }
    expect((await verify({ email, code: wrong })).body.code).toBe("too_many_attempts");
    expect(
      (await verify({ email, code: right, consent: CONSENT, cpf: freshCpf() })).body.code,
    ).toBe("too_many_attempts");
  });

  it("código vencido dá code_expired", async () => {
    const email = freshEmail();
    await requestCode(email).expect(202);
    await prisma.loginCode.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
      where: { consumedAt: null },
    });
    const r = await verify({
      email,
      code: mailer.lastCodeFor(email),
      consent: CONSENT,
      cpf: freshCpf(),
    });
    expect(r.body.code).toBe("code_expired");
  });

  it("e-mail sem código pedido responde invalid_code (não revela nada)", async () => {
    const r = await verify({ email: freshEmail(), code: "123456" });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe("invalid_code");
  });

  it("pedir de novo antes de 60 s dá 429 com Retry-After", async () => {
    const email = freshEmail();
    await requestCode(email).expect(202);
    const r = await requestCode(email);
    expect(r.status).toBe(429);
    expect(r.body.code).toBe("too_many_requests");
    expect(Number(r.headers["retry-after"])).toBeGreaterThan(0);
    expect(Number(r.headers["retry-after"])).toBeLessThanOrEqual(60);
  });

  it("pedir outro código aposenta o anterior", async () => {
    const email = freshEmail();
    await requestCode(email).expect(202);
    const old = mailer.lastCodeFor(email)!;
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await requestCode(email).expect(202);
    const fresh = mailer.lastCodeFor(email)!;
    if (old !== fresh)
      expect(
        (await verify({ email, code: old, consent: CONSENT, cpf: freshCpf() })).body.code,
      ).toBe("invalid_code");
    expect((await verify({ email, code: fresh, consent: CONSENT, cpf: freshCpf() })).status).toBe(
      200,
    );
  });

  it("guarda só o hash do código, nunca o código nem o e-mail", async () => {
    const email = freshEmail();
    await requestCode(email).expect(202);
    const code = mailer.lastCodeFor(email)!;
    const rows = await prisma.$queryRaw<Record<string, unknown>[]>`SELECT * FROM login_codes`;
    const dump = JSON.stringify(rows, (_k, v) =>
      v instanceof Uint8Array ? Buffer.from(v).toString("latin1") : v,
    );
    expect(dump).not.toContain(email);
    expect(Object.keys(rows[0]!)).not.toContain("code");
    const raw = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM login_codes WHERE encode(code_hash, 'escape') LIKE ${"%" + code + "%"}`;
    expect(Number(raw[0]!.n)).toBe(0);
  });

  it("recusa e-mail inválido e campos a mais", async () => {
    expect((await requestCode("nao-e-email")).body.code).toBe("validation_failed");
    const extra = await request(server())
      .post("/v1/auth/code")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({ email: freshEmail(), isAdmin: true });
    expect(extra.status).toBe(400);
  });

  it("limite por IP da rota: 5 pedidos por minuto", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) await requestCode(freshEmail(), ip).expect(202);
    const r = await requestCode(freshEmail(), ip);
    expect(r.status).toBe(429);
  });
});

describe("envio do código que falha (M1-13, RNF-SEG-17)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailer: MemoryMailer;

  beforeAll(async () => {
    ({ app, prisma, mailer } = await buildApp());
  });
  afterAll(async () => {
    await app.close();
  });

  const post = (path: string, body: object, ip = freshIp()) =>
    request(app.getHttpServer())
      .post(`/v1/auth/${path}`)
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", ip)
      .send(body);
  const enter = (email: string, code: string) =>
    post("verify", { email, code, rememberDevice: true, consent: CONSENT, cpf: freshCpf() });

  /** O próximo envio falha. Devolve o código que não saiu. */
  function failNextSend() {
    const unsent = { code: "" };
    vi.spyOn(mailer, "sendLoginCode").mockImplementationOnce(async (_to, code) => {
      unsent.code = code;
      throw new MailDeliveryError(403, "validation_error");
    });
    return unsent;
  }

  it("diz que o e-mail não saiu, deixa tentar na hora e mantém a espera depois do envio certo", async () => {
    const email = freshEmail("falha");
    failNextSend();
    const failed = await post("code", { email });
    expect(failed.status).toBe(502);
    expect(failed.body.code).toBe("email_not_sent");
    expect(failed.headers["retry-after"]).toBeUndefined();
    expect(JSON.stringify(failed.body)).not.toContain(email);

    await post("code", { email }).expect(202);
    const again = await post("code", { email });
    expect(again.status).toBe(429);
    expect(Number(again.headers["retry-after"])).toBeGreaterThan(0);
    await enter(email, mailer.lastCodeFor(email)!).expect(200);
  });

  it("o código que não saiu não serve para entrar", async () => {
    const email = freshEmail("falha");
    const unsent = failNextSend();
    await post("code", { email }).expect(502);
    expect(unsent.code).toMatch(/^\d{6}$/);
    const r = await enter(email, unsent.code);
    expect(r.status).toBe(400);
    expect(r.body.code).toBe("invalid_code");
  });

  it("uma falha depois de um envio certo: o código que chegou continua valendo", async () => {
    const email = freshEmail("falha");
    await post("code", { email }).expect(202);
    const arrived = mailer.lastCodeFor(email)!;
    // Passa a espera de 60 s, sem vencer o código.
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    const unsent = failNextSend();
    await post("code", { email }).expect(502);
    if (unsent.code !== arrived)
      expect((await enter(email, unsent.code)).body.code).toBe("invalid_code");
    await enter(email, arrived).expect(200);
  });

  it("responde igual exista a conta ou não", async () => {
    const existing = freshEmail("falha");
    await post("code", { email: existing }).expect(202);
    await enter(existing, mailer.lastCodeFor(existing)!).expect(200);
    await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });

    failNextSend();
    const a = await post("code", { email: existing });
    failNextSend();
    const b = await post("code", { email: freshEmail("falha") });
    expect(a.status).toBe(502);
    expect(b.status).toBe(502);
    expect(a.body).toEqual(b.body);
  });

  it("as falhas contam nos limites por e-mail, por IP e no teto do dia", async () => {
    const total = await prisma.loginCode.count();
    const cases: { limits: Partial<AuthLimits>; sameEmail: boolean; sameIp: boolean }[] = [
      { limits: { perEmailPerDay: 2 }, sameEmail: true, sameIp: false },
      { limits: { perIpPerDay: 2 }, sameEmail: false, sameIp: true },
      // Os dois casos de cima já gravaram 4 linhas.
      { limits: { perDayTotal: total + 6 }, sameEmail: false, sameIp: false },
    ];
    for (const { limits, sameEmail, sameIp } of cases) {
      const limited = await buildApp(limits);
      try {
        vi.spyOn(limited.mailer, "sendLoginCode").mockRejectedValue(
          new MailDeliveryError(null, "TimeoutError"),
        );
        const email = freshEmail("falha");
        const ip = freshIp();
        const statuses: number[] = [];
        for (let i = 0; i < 3; i++) {
          const r = await request(limited.app.getHttpServer())
            .post("/v1/auth/code")
            .set("X-Requested-With", "rumo")
            .set("X-Forwarded-For", sameIp ? ip : freshIp())
            .send({ email: sameEmail ? email : freshEmail("falha") });
          statuses.push(r.status);
        }
        expect(statuses, JSON.stringify(limits)).toEqual([502, 502, 429]);
      } finally {
        await limited.app.close();
      }
    }
  });
});

describe("limites diários de envio (RNF-SEG-17)", () => {
  async function exhaust(limits: Partial<AuthLimits>, sameEmail: boolean, sameIp: boolean) {
    const { app, prisma } = await buildApp(limits);
    try {
      const email = freshEmail();
      const ip = freshIp();
      const statuses: number[] = [];
      for (let i = 0; i < 3; i++) {
        // Volta o relógio dos códigos já pedidos, para não esbarrar na espera de 60 s.
        await prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
        const r = await request(app.getHttpServer())
          .post("/v1/auth/code")
          .set("X-Requested-With", "rumo")
          .set("X-Forwarded-For", sameIp ? ip : freshIp())
          .send({ email: sameEmail ? email : freshEmail() });
        statuses.push(r.status);
      }
      return statuses;
    } finally {
      await app.close();
    }
  }

  it("por e-mail", async () => {
    expect(await exhaust({ perEmailPerDay: 2 }, true, false)).toEqual([202, 202, 429]);
  });

  it("por IP", async () => {
    expect(await exhaust({ perIpPerDay: 2 }, false, true)).toEqual([202, 202, 429]);
  });

  it("teto total de envios (gasto)", async () => {
    const { app, prisma } = await buildApp();
    const total = await prisma.loginCode.count();
    await app.close();
    expect(await exhaust({ perDayTotal: total + 2 }, false, false)).toEqual([202, 202, 429]);
  });
});
