import { randomBytes } from "node:crypto";

import { Controller, Get, type INestApplication, RequestMethod } from "@nestjs/common";
import { METHOD_METADATA } from "@nestjs/common/constants";
import { Test } from "@nestjs/testing";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AdminAuthService } from "../src/admin/admin-auth.service";
import { ADMIN_IDLE_MS, ADMIN_MAX_MS } from "../src/admin/admin-sessions.service";
import { AdminController } from "../src/admin/admin.controller";
import { grantAdmin, resetSecondFactor, revokeAdmin } from "../src/admin/manage-admins";
import { maskPersonalData } from "../src/admin/masking";
import {
  base32Decode,
  base32Encode,
  matchTotp,
  newTotpSecret,
  totpCode,
  totpStep,
} from "../src/admin/totp";
import { AppModule } from "../src/app.module";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { REDACTED_PATHS } from "../src/common/logging";
import { IS_PUBLIC } from "../src/common/public.decorator";
import { readEnv } from "../src/config/env";
import { setupApp } from "../src/setup-app";
import { SecurityAuditService } from "../src/security-audit/security-audit.service";
import { freshIp, startTestApp, type TestApp, type TestUser } from "./support/test-app";

// Papel de admin e segundo fator (M7-02, RF-ADM-01, RNF-SEG-10, RNF-SEG-40). Só contas e segredos fictícios.

/** Rota do painel feita por outra área que esqueceu de se proteger e de mascarar. */
@Controller("admin/probe")
class ProbeController {
  @Get()
  read() {
    return { items: [{ name: "Parceiro", personName: "Ana", email: "ana@exemplo.com" }] };
  }
}

let t: TestApp;
let probe: INestApplication;
const cipher = FieldCipher.fromEnv(readEnv());

beforeAll(async () => {
  t = await startTestApp();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();
  probe = moduleRef.createNestApplication({ logger: false });
  setupApp(probe, readEnv());
  await probe.init();
});
afterAll(async () => {
  await probe.close();
  await t.close();
});

const post = (url: string, cookie = "") =>
  t
    .http()
    .post(url)
    .set("X-Requested-With", "rumo")
    .set("X-Forwarded-For", freshIp())
    .set("Cookie", cookie);
const getMe = (cookie: string) => t.http().get("/v1/admin/me").set("Cookie", cookie);
const reveal = (cookie: string) => post("/v1/admin/me/email/reveal", cookie);
const viewsOf = (user: TestUser) =>
  t.prisma.securityEvent.findMany({ where: { kind: "admin_access", actorUserId: user.id } });
const getProbe = (cookie: string) =>
  request(probe.getHttpServer()).get("/v1/admin/probe").set("Cookie", cookie);

const setCookie = (res: request.Response) =>
  (res.headers["set-cookie"] as unknown as string[] | undefined)?.find((c) =>
    c.startsWith("rumo_admin="),
  ) ?? "";
const cookieOf = (res: request.Response) => setCookie(res).split(";")[0]!;

/** Primeiro passo: código do e-mail. Devolve a sessão à espera do segundo fator. */
async function emailLogin(user: TestUser) {
  // O limite de "um código por minuto" vale por e-mail.
  await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
  expect((await post("/v1/auth/code").send({ email: user.email })).status).toBe(202);
  return post("/v1/admin/login").send({
    email: user.email,
    code: t.mailer.lastCodeFor(user.email),
  });
}

/** Admin com o papel dado pelo script e o app autenticador confirmado. */
async function newAdmin(label = "admin") {
  const user = await t.signIn(label);
  const setupCode = await grantAdmin(t.prisma, cipher, user.email);
  const pending = cookieOf(await emailLogin(user));
  const setup = await post("/v1/admin/second-factor/setup", pending).send({ setupCode });
  expect(setup.status, JSON.stringify(setup.body)).toBe(200);
  const secret = setup.body.secret as string;
  const code = totpCode(secret, totpStep());
  const confirm = await post("/v1/admin/second-factor/confirm", pending).send({ code });
  expect(confirm.status).toBe(204);
  return { user, secret, setupCode, code, pending, cookie: cookieOf(confirm) };
}

const adminRow = (user: TestUser) =>
  t.prisma.admin.findUniqueOrThrow({ where: { userId: user.id }, include: { sessions: true } });
/** Um código que ainda não foi usado, sem esperar 30 segundos. */
async function unusedCode(user: TestUser, secret: string) {
  await t.prisma.admin.update({ where: { userId: user.id }, data: { totpLastStep: null } });
  return totpCode(secret, totpStep());
}
const wrongCode = (secret: string) => {
  const valid = [-2, -1, 0, 1, 2].map((d) => totpCode(secret, totpStep() + d));
  return ["000000", "111111", "222222", "333333", "444444", "555555"].find(
    (c) => !valid.includes(c),
  )!;
};

describe("TOTP (RFC 6238)", () => {
  const rfcSecret = base32Encode(Buffer.from("12345678901234567890"));

  it("gera os códigos dos exemplos da RFC", () => {
    // Apêndice B da RFC 6238 (SHA-1), com os 6 últimos números.
    for (const [seconds, code] of [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
      [20000000000, "353130"],
    ] as const) {
      expect(totpCode(rfcSecret, totpStep(seconds * 1000))).toBe(code);
    }
  });

  it("base32 vai e volta, e o segredo tem 160 bits", () => {
    for (const size of [1, 5, 13, 20]) {
      const bytes = randomBytes(size);
      expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    }
    expect(base32Decode(newTotpSecret())).toHaveLength(20);
  });

  it("aceita 30 s de diferença para cada lado, recusa o resto e o que já foi usado", () => {
    const now = 1_800_000_000_000;
    const step = totpStep(now);
    for (const delta of [-1, 0, 1]) {
      expect(matchTotp(rfcSecret, totpCode(rfcSecret, step + delta), null, now)).toBe(step + delta);
    }
    for (const delta of [-2, 2]) {
      expect(matchTotp(rfcSecret, totpCode(rfcSecret, step + delta), null, now)).toBeNull();
    }
    expect(matchTotp(rfcSecret, totpCode(rfcSecret, step), step, now)).toBeNull();
    expect(matchTotp(rfcSecret, totpCode(rfcSecret, step - 1), step, now)).toBeNull();
    expect(matchTotp(rfcSecret, "12345", null, now)).toBeNull();
  });
});

describe("quem não é admin não entra no painel (RNF-SEG-40)", () => {
  it("pessoa comum logada no app recebe 401 nas rotas do painel", async () => {
    const ana = await t.signIn("comum");
    expect((await ana.get("/v1/admin/me")).status).toBe(401);
    expect((await getProbe(ana.cookie)).status).toBe(401);
    // O token do app no lugar do token do painel também não serve.
    const access = /rumo_access=([^;]+)/.exec(ana.cookie)![1]!;
    expect((await getMe(`rumo_admin=${access}`)).status).toBe(401);
  });

  it("pessoa comum e e-mail sem conta têm a mesma resposta no login do painel", async () => {
    const ana = await t.signIn("comum");
    const res = await emailLogin(ana);
    expect({ status: res.status, code: res.body.code }).toEqual({
      status: 403,
      code: "admin_only",
    });
    expect(setCookie(res)).toBe("");

    const email = `semconta-${Date.now()}@exemplo.com`;
    const passes = await t.prisma.signupPass.count();
    await post("/v1/auth/code").send({ email });
    const none = await post("/v1/admin/login").send({ email, code: t.mailer.lastCodeFor(email) });
    expect(none.status).toBe(403);
    expect(none.body).toEqual(res.body);
    // Ninguém cria conta pelo painel: nada de passe de cadastro (M7-28).
    expect(await t.prisma.signupPass.count()).toBe(passes);
  });

  it("código de e-mail errado não abre sessão nem conta se o e-mail é de admin", async () => {
    const { user } = await newAdmin();
    await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await post("/v1/auth/code").send({ email: user.email });
    const right = t.mailer.lastCodeFor(user.email);
    const code = right === "000000" ? "111111" : "000000";
    const res = await post("/v1/admin/login").send({ email: user.email, code });
    expect(res.body.code).toBe("invalid_code");
    expect(setCookie(res)).toBe("");
  });

  it("toda rota do painel nasce fechada: só entrar e sair são públicas", async () => {
    const proto = AdminController.prototype as unknown as Record<string, object>;
    const handlers = Object.getOwnPropertyNames(proto).filter(
      (name) => Reflect.getMetadata(METHOD_METADATA, proto[name]!) !== undefined,
    );
    const open = handlers.filter((name) => Reflect.getMetadata(IS_PUBLIC, proto[name]!) === true);
    expect(open.sort()).toEqual(["login", "logout"]);
    const early = handlers.filter(
      (name) => Reflect.getMetadata("adminBeforeSecondFactor", proto[name]!) === true,
    );
    expect(early.sort()).toEqual(["confirm", "setup", "verify"]);
    expect(RequestMethod[Reflect.getMetadata(METHOD_METADATA, proto.me!) as number]).toBe("GET");
    // Endereço escrito de outro jeito cai na mesma trava.
    const ana = await t.signIn("comum");
    for (const url of ["/v1/ADMIN/me", "/V1/admin/me/", "/v1/%61dmin/me"]) {
      expect([401, 404]).toContain((await ana.get(url)).status);
    }
  });
});

describe("segundo fator obrigatório (RNF-SEG-10)", () => {
  it("admin sem segundo fator não abre nada além do cadastro", async () => {
    const user = await t.signIn("admin");
    await grantAdmin(t.prisma, cipher, user.email);
    const login = await emailLogin(user);
    expect(login.body).toEqual({ nextStep: "second_factor_setup" });
    const pending = cookieOf(login);
    for (const res of [await getMe(pending), await getProbe(pending)]) {
      expect({ status: res.status, code: res.body.code }).toEqual({
        status: 403,
        code: "second_factor_required",
      });
    }
    const skip = await post("/v1/admin/second-factor", pending).send({ code: "123456" });
    expect(skip.body.code).toBe("second_factor_setup_required");
  });

  it("segredo gerado e não confirmado não vale: a sessão continua fechada", async () => {
    const user = await t.signIn("admin");
    const setupCode = await grantAdmin(t.prisma, cipher, user.email);
    const pending = cookieOf(await emailLogin(user));
    const first = await post("/v1/admin/second-factor/setup", pending).send({ setupCode });
    expect((await getMe(pending)).status).toBe(403);
    const code = totpCode(first.body.secret as string, totpStep());
    expect((await post("/v1/admin/second-factor", pending).send({ code })).status).toBe(409);

    // Pedir de novo troca o segredo: o primeiro deixa de servir.
    await post("/v1/admin/second-factor/setup", pending).send({ setupCode });
    const old = await post("/v1/admin/second-factor/confirm", pending).send({ code });
    expect(old.body.code).toBe("invalid_code");
    expect((await adminRow(user)).totpConfirmedAt).toBeNull();
  });

  it("sem o código de cadastro do script, quem tem só o e-mail não cadastra celular", async () => {
    const user = await t.signIn("admin");
    const setupCode = await grantAdmin(t.prisma, cipher, user.email);
    const pending = cookieOf(await emailLogin(user));
    const wrong = await post("/v1/admin/second-factor/setup", pending).send({
      setupCode: "AAAA-BBBB-CCCC-DDDD-EEEE",
    });
    expect(wrong.body.code).toBe("invalid_setup_code");
    await t.prisma.admin.update({
      where: { userId: user.id },
      data: { setupExpiresAt: new Date(Date.now() - 1) },
    });
    const late = await post("/v1/admin/second-factor/setup", pending).send({ setupCode });
    expect(late.body.code).toBe("invalid_setup_code");
    expect((await adminRow(user)).totpSecretCiphertext).toBeNull();
  });

  it("cadastro completo abre o painel, com o e-mail mascarado e o cookie separado", async () => {
    const { user, pending, cookie, setupCode } = await newAdmin();
    const me = await getMe(cookie);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("a***@exemplo.com");
    expect(me.headers["cache-control"]).toBe("no-store");
    // O token de antes do segundo fator morre, e o do painel não abre o app.
    expect((await getMe(pending)).status).toBe(401);
    const app = await t.http().get("/v1/me").set("Cookie", cookie.replace("admin", "access"));
    expect(app.status).toBe(401);

    const again = await post("/v1/admin/second-factor/setup", cookie).send({ setupCode });
    expect(again.body.code).toBe("second_factor_already_set");
    const login = await emailLogin(user);
    expect(login.body).toEqual({ nextStep: "second_factor" });
    expect(setCookie(login)).toMatch(/Path=\/v1\/admin; HttpOnly; SameSite=Strict/);
  });

  it("recusa código errado, repetido e vencido com a mesma resposta", async () => {
    const { user, secret, code: used } = await newAdmin();
    const pending = cookieOf(await emailLogin(user));
    const expired = totpCode(secret, totpStep() - 3);
    const answers = [];
    for (const code of [wrongCode(secret), used, expired]) {
      const res = await post("/v1/admin/second-factor", pending).send({ code });
      answers.push({ status: res.status, body: res.body as unknown, cookie: setCookie(res) });
    }
    expect(answers[0]).toMatchObject({ status: 400, body: { code: "invalid_code" }, cookie: "" });
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    expect((await getMe(pending)).status).toBe(403);

    const code = await unusedCode(user, secret);
    const right = await post("/v1/admin/second-factor", pending).send({ code });
    expect(right.status).toBe(204);
    expect((await getMe(cookieOf(right))).status).toBe(200);
  });

  it("o mesmo código em dois pedidos juntos só abre uma sessão", async () => {
    const { user, secret } = await newAdmin();
    const first = cookieOf(await emailLogin(user));
    const second = cookieOf(await emailLogin(user));
    const code = await unusedCode(user, secret);
    const results = await Promise.all(
      [first, second].map((cookie) => post("/v1/admin/second-factor", cookie).send({ code })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
  });

  it("trava depois de 5 erros, mesmo entrando de novo, e destrava depois do tempo", async () => {
    const { user, secret } = await newAdmin();
    const pending = cookieOf(await emailLogin(user));
    const code = wrongCode(secret);
    // Juntos: pedidos ao mesmo tempo não passam do limite.
    const burst = await Promise.all(
      Array.from({ length: 8 }, () => post("/v1/admin/second-factor", pending).send({ code })),
    );
    expect(burst.filter((r) => r.status === 400)).toHaveLength(5);
    expect(burst.filter((r) => r.status === 429)).toHaveLength(3);

    const again = cookieOf(await emailLogin(user));
    const right = await unusedCode(user, secret);
    const blocked = await post("/v1/admin/second-factor", again).send({ code: right });
    expect(blocked.body.code).toBe("too_many_attempts");
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(800);

    await t.prisma.admin.update({
      where: { userId: user.id },
      data: { lockedUntil: new Date(Date.now() - 1) },
    });
    const wrong = await post("/v1/admin/second-factor", again).send({ code });
    expect(wrong.body.code).toBe("invalid_code");
    const open = await post("/v1/admin/second-factor", again).send({ code: right });
    expect(open.status).toBe(204);
    expect(await adminRow(user)).toMatchObject({ failedAttempts: 0, lockedUntil: null });
  });
});

describe("sessão curta e papel conferido no servidor (RNF-SEG-40)", () => {
  it("papel retirado durante a sessão vale na chamada seguinte", async () => {
    const { user, cookie } = await newAdmin();
    expect((await getMe(cookie)).status).toBe(200);
    await revokeAdmin(t.prisma, cipher, user.email);
    expect((await getMe(cookie)).body.code).toBe("session_revoked");
    expect((await getProbe(cookie)).status).toBe(401);
    expect((await emailLogin(user)).body.code).toBe("admin_only");
    expect((await adminRow(user)).totpSecretCiphertext).toBeNull();
    // Continua sendo uma pessoa comum no app.
    expect((await user.get("/v1/me")).status).toBe(200);
  });

  it("só a marca de retirado já fecha, mesmo com a sessão aberta no banco", async () => {
    const { user, cookie } = await newAdmin();
    await t.prisma.admin.update({ where: { userId: user.id }, data: { revokedAt: new Date() } });
    expect((await getMe(cookie)).status).toBe(401);
  });

  it("papel retirado entre o e-mail e o segundo fator também fecha", async () => {
    const { user, secret } = await newAdmin();
    const pending = cookieOf(await emailLogin(user));
    const code = await unusedCode(user, secret);
    await revokeAdmin(t.prisma, cipher, user.email);
    expect((await post("/v1/admin/second-factor", pending).send({ code })).status).toBe(401);
  });

  it("cai sem uso, não passa do limite total e sai na hora", async () => {
    const { user, cookie } = await newAdmin();
    const id = (await adminRow(user)).sessions.find((s) => s.secondFactorAt)!.id;
    const ago = (ms: number) => new Date(Date.now() - ms);

    await t.prisma.adminSession.update({
      where: { id },
      data: { lastUsedAt: ago(5 * 60_000), secondFactorAt: ago(ADMIN_MAX_MS - 60_000) },
    });
    const me = await getMe(cookie);
    const left = new Date(me.body.sessionExpiresAt as string).getTime() - Date.now();
    expect(left).toBeLessThanOrEqual(60_000);
    expect(left).toBeLessThan(ADMIN_IDLE_MS);

    await t.prisma.adminSession.update({ where: { id }, data: { expiresAt: ago(1) } });
    expect((await getMe(cookie)).body.code).toBe("session_expired");

    const other = await newAdmin();
    const out = await post("/v1/admin/logout", other.cookie);
    expect(out.status).toBe(204);
    expect((await getMe(other.cookie)).status).toBe(401);
    expect((await post("/v1/admin/logout")).status).toBe(204);
  });
});

describe('"mostrar" grava na auditoria antes de revelar (M7-04, RNF-SEG-10)', () => {
  it("mostra o e-mail inteiro e grava quem viu o quê, sem o dado", async () => {
    const { user, cookie } = await newAdmin();
    const res = await reveal(cookie);
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: { email: user.email },
    });
    expect(res.headers["cache-control"]).toBe("no-store");
    const views = await viewsOf(user);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      userId: user.id,
      details: { action: "reveal", fields: ["email"] },
    });
    // O "mostrar" não muda o padrão: a consulta continua mascarada.
    expect((await getMe(cookie)).body.email).not.toBe(user.email);
  });

  it("se a auditoria não gravar, não lê nem revela", async () => {
    const { user, cookie } = await newAdmin();
    const audit = vi
      .spyOn(t.app.get(SecurityAuditService), "record")
      .mockRejectedValue(new Error("banco fora"));
    const read = vi.spyOn(t.app.get(AdminAuthService), "emailOf");
    try {
      const res = await reveal(cookie);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain(user.email);
      expect(read).not.toHaveBeenCalled();
    } finally {
      audit.mockRestore();
      read.mockRestore();
    }
    expect(await viewsOf(user)).toHaveLength(0);
  });

  it("pessoa comum e admin sem segundo fator não revelam nem gravam", async () => {
    const ana = await t.signIn("comum");
    expect((await reveal(ana.cookie)).status).toBe(401);
    const { user, cookie } = await newAdmin();
    const pending = cookieOf(await emailLogin(user));
    const res = await reveal(pending);
    expect({ status: res.status, code: res.body.code }).toEqual({
      status: 403,
      code: "second_factor_required",
    });
    await revokeAdmin(t.prisma, cipher, user.email);
    expect((await reveal(cookie)).status).toBe(401);
    expect([...(await viewsOf(ana)), ...(await viewsOf(user))]).toEqual([]);
  });
});

describe("script de admins", () => {
  it("celular perdido: apaga o segundo fator, derruba a sessão e exige cadastrar de novo", async () => {
    const { user, secret, cookie, setupCode: old } = await newAdmin();
    const setupCode = await resetSecondFactor(t.prisma, cipher, user.email);
    expect((await getMe(cookie)).status).toBe(401);

    const login = await emailLogin(user);
    expect(login.body).toEqual({ nextStep: "second_factor_setup" });
    const pending = cookieOf(login);
    expect((await getMe(pending)).status).toBe(403);
    const code = totpCode(secret, totpStep());
    expect((await post("/v1/admin/second-factor", pending).send({ code })).status).toBe(409);
    const reused = await post("/v1/admin/second-factor/setup", pending).send({ setupCode: old });
    expect(reused.body.code).toBe("invalid_setup_code");
    const typed = setupCode.toLowerCase().replaceAll("-", " ");
    const setup = await post("/v1/admin/second-factor/setup", pending).send({ setupCode: typed });
    expect(setup.status).toBe(200);
    expect(setup.body.secret).not.toBe(secret);
  });

  it("recusa conta que não existe, papel repetido e quem não é admin", async () => {
    const ana = await t.signIn("comum");
    await expect(grantAdmin(t.prisma, cipher, "ninguem@exemplo.com")).rejects.toThrow(
      /Não há conta/,
    );
    await expect(resetSecondFactor(t.prisma, cipher, ana.email)).rejects.toThrow(/não é admin/);
    await expect(revokeAdmin(t.prisma, cipher, ana.email)).rejects.toThrow(/não é admin/);
    await grantAdmin(t.prisma, cipher, ` ${ana.email.toUpperCase()} `);
    await expect(grantAdmin(t.prisma, cipher, ana.email)).rejects.toThrow(/já é admin/);
  });
});

describe("segredo e dados pessoais", () => {
  it("o segredo fica cifrado, preso à conta, e o código de cadastro só como hash", async () => {
    const user = await t.signIn("admin");
    const setupCode = await grantAdmin(t.prisma, cipher, user.email);
    const pending = cookieOf(await emailLogin(user));
    const setup = await post("/v1/admin/second-factor/setup", pending).send({ setupCode });
    const secret = setup.body.secret as string;
    expect(setup.body.otpauthUrl).toContain(`secret=${secret}`);
    expect(decodeURIComponent(setup.body.otpauthUrl as string)).not.toContain(user.email);

    const row = await adminRow(user);
    const raw = JSON.stringify(row, (_k, v: unknown) =>
      v instanceof Uint8Array ? Buffer.from(v).toString("latin1") : v,
    );
    expect(raw).not.toContain(secret);
    expect(raw).not.toContain(setupCode);
    expect(() => cipher.decrypt(row.totpSecretCiphertext!, "admins.totp_secret:outra")).toThrow();
  });

  it("segredo e códigos saem do log mesmo se alguém registrar a resposta inteira", () => {
    const lines: string[] = [];
    const logger = pino({ redact: REDACTED_PATHS }, { write: (line) => void lines.push(line) });
    const body = { secret: "SEGREDO", otpauthUrl: "otpauth://SEGREDO", setupCode: "CADASTRO" };
    logger.info({ body, sent: { code: "123456" } });
    expect(lines.join("")).not.toMatch(/SEGREDO|CADASTRO|123456/);
  });

  it("rota nova do painel sai mascarada sem fazer nada", async () => {
    const { cookie } = await newAdmin();
    expect((await getProbe(cookie)).body).toEqual({
      items: [{ name: "Parceiro", personName: "A***", email: "a***@exemplo.com" }],
    });
    const date = new Date(0);
    expect(
      maskPersonalData({
        phone: "+5511912345678",
        cpf: "12345678909",
        emails: ["bia@exemplo.com"],
        newEmail: null,
        total: 10,
        date,
      }),
    ).toEqual({
      phone: "***5678",
      cpf: "***09",
      emails: ["b***@exemplo.com"],
      newEmail: null,
      total: 10,
      date,
    });
  });
});
