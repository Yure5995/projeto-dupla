import "reflect-metadata";

import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { AppModule } from "../src/app.module";
import { readEnv } from "../src/config/env";
import { PrismaService } from "../src/database/prisma.service";
import { MailDeliveryError, Mailer, MemoryMailer } from "../src/mail/mailer";
import { setupApp } from "../src/setup-app";
import { freshCpf } from "./support/cpf";

// M0-10: recuperar o acesso trocando o e-mail, com os dois códigos e espera de 24 h (RNF-SEG-19).

const CONSENT = { termsVersion: "2026-12-15", privacyVersion: "2026-12-15", isAdult: true };
let n = 0;
const freshEmail = (prefix = "troca") => `${prefix}${++n}-${Date.now()}@exemplo.com`;
const freshIp = () => `10.7.${Math.floor(++n / 250)}.${n % 250}`;

describe("troca de e-mail (M0-10)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailer: MemoryMailer;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    setupApp(app, readEnv());
    await app.init();
    prisma = moduleRef.get(PrismaService);
    mailer = moduleRef.get(Mailer) as MemoryMailer;
  });
  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const rewindCodes = () =>
    prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });

  /** Entra (criando a conta se precisar) e devolve o cabeçalho de cookie. */
  async function login(email: string, consent = true): Promise<string> {
    await rewindCodes();
    await http()
      .post("/v1/auth/code")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({ email })
      .expect(202);
    const r = await http()
      .post("/v1/auth/verify")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({
        email,
        code: mailer.lastCodeFor(email),
        rememberDevice: true,
        ...(consent ? { consent: CONSENT, cpf: freshCpf() } : {}),
      });
    if (r.status !== 200) return `status:${r.status}:${r.body.code}`;
    const raw = r.headers["set-cookie"] as unknown as string[];
    return raw.map((c) => c.split(";")[0]).join("; ");
  }

  const post = (url: string, cookie: string) =>
    http()
      .post(url)
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .set("Cookie", cookie);

  async function requestChange(cookie: string, newEmail: string) {
    await prisma.emailChange.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    return post("/v1/me/email-change", cookie).send({ newEmail });
  }

  async function schedule(oldEmail: string, newEmail: string) {
    const cookie = await login(oldEmail);
    expect((await requestChange(cookie, newEmail)).status).toBe(202);
    const r = await post("/v1/me/email-change/confirm", cookie).send({
      oldCode: mailer.lastChangeCodeFor(oldEmail),
      newCode: mailer.lastChangeCodeFor(newEmail),
    });
    expect(r.status).toBe(200);
    return { cookie, effectiveAt: new Date(r.body.effectiveAt) };
  }

  const passTheWait = () =>
    prisma.emailChange.updateMany({
      where: { effectiveAt: { not: null } },
      data: { effectiveAt: new Date(Date.now() - 1000) },
    });
  const noticesTo = (to: string) => mailer.accountNotices.filter((m) => m.to === to);

  it("e-mail que não sai: avisa, deixa tentar na hora e conta no limite do dia (M1-13)", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const cookie = await login(oldEmail);
    const ask = () => post("/v1/me/email-change", cookie).send({ newEmail });
    const failure = new MailDeliveryError(null, "TimeoutError");

    // Falha no primeiro e-mail, e depois só no segundo (o do endereço novo).
    vi.spyOn(mailer, "sendEmailChangeCode").mockRejectedValueOnce(failure);
    const first = await ask();
    expect(first.status).toBe(502);
    expect(first.body.code).toBe("email_not_sent");
    vi.spyOn(mailer, "sendEmailChangeCode")
      .mockImplementationOnce(async () => {})
      .mockRejectedValueOnce(failure);
    expect((await ask()).status).toBe(502);

    // Nada fica em andamento.
    const current = await http().get("/v1/me/email-change").set("Cookie", cookie);
    expect(current.body.item).toBeNull();

    // O envio certo sai na hora, e a espera de 60 s volta a valer, mesmo cancelando a troca.
    expect((await ask()).status).toBe(202);
    expect((await ask()).status).toBe(429);
    await http()
      .delete("/v1/me/email-change")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .set("Cookie", cookie)
      .expect(204);
    expect((await ask()).status).toBe(429);

    // 3 pedidos até aqui, com as falhas. Mais 2 falhas chegam ao limite de 5 por dia.
    await prisma.emailChange.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    for (let i = 0; i < 2; i++) {
      vi.spyOn(mailer, "sendEmailChangeCode").mockRejectedValueOnce(failure);
      expect((await ask()).status).toBe(502);
    }
    expect((await ask()).status).toBe(429);
  });

  it("troca completa: dois códigos, 24 h de espera com aviso, e depois entra pelo e-mail novo", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const before = Date.now();
    const { cookie, effectiveAt } = await schedule(oldEmail, newEmail);

    // Marcada para 24 h depois, com aviso nos dois e-mails.
    expect(effectiveAt.getTime() - before).toBeGreaterThanOrEqual(24 * 3_600_000 - 5000);
    expect(noticesTo(oldEmail)).toHaveLength(1);
    expect(noticesTo(newEmail)).toHaveLength(1);
    expect(noticesTo(oldEmail)[0]!.message).toContain(newEmail);

    const pending = await http().get("/v1/me/email-change").set("Cookie", cookie);
    expect(pending.body.item).toMatchObject({ newEmail, status: "scheduled" });

    // Durante a espera, nada mudou: a conta ainda é do e-mail antigo.
    expect((await http().get("/v1/me").set("Cookie", cookie)).body.email).toBe(oldEmail);

    await passTheWait();
    const me = await http().get("/v1/me").set("Cookie", cookie);
    expect(me.body.email).toBe(newEmail);
    expect(noticesTo(oldEmail).at(-1)!.message).toContain("agora é");

    // O e-mail novo entra na mesma conta; o antigo não entra mais nela.
    const viaNew = await login(newEmail, false);
    expect(viaNew).not.toMatch(/^status:/);
    const sameAccount = await http().get("/v1/me").set("Cookie", viaNew);
    expect(sameAccount.body.id).toBe(me.body.id);
    expect(await login(oldEmail, false)).toBe("status:400:consent_required");
  });

  it("cancelar durante a espera: nada muda e os dois e-mails são avisados", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const { cookie } = await schedule(oldEmail, newEmail);

    const r = await http()
      .delete("/v1/me/email-change")
      .set("X-Requested-With", "rumo")
      .set("Cookie", cookie);
    expect(r.status).toBe(204);
    expect(noticesTo(oldEmail).at(-1)!.message).toContain("cancelada");
    expect(noticesTo(newEmail).at(-1)!.message).toContain("cancelada");

    await passTheWait();
    expect((await http().get("/v1/me").set("Cookie", cookie)).body.email).toBe(oldEmail);
    expect((await http().get("/v1/me/email-change").set("Cookie", cookie)).body.item).toBeNull();
  });

  it("sem o código do e-mail antigo não troca: invalid_code e, na 5ª, too_many_attempts", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const cookie = await login(oldEmail);
    expect((await requestChange(cookie, newEmail)).status).toBe(202);
    const newCode = mailer.lastChangeCodeFor(newEmail)!;
    const right = mailer.lastChangeCodeFor(oldEmail)!;
    const wrong = right === "000000" ? "111111" : "000000";

    for (let i = 0; i < 4; i++) {
      const r = await post("/v1/me/email-change/confirm", cookie).send({ oldCode: wrong, newCode });
      expect(r.body.code).toBe("invalid_code");
    }
    expect(
      (await post("/v1/me/email-change/confirm", cookie).send({ oldCode: wrong, newCode })).body
        .code,
    ).toBe("too_many_attempts");
    expect(
      (await post("/v1/me/email-change/confirm", cookie).send({ oldCode: right, newCode })).body
        .code,
    ).toBe("too_many_attempts");
  });

  it("códigos vencidos dão code_expired", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const cookie = await login(oldEmail);
    expect((await requestChange(cookie, newEmail)).status).toBe(202);
    await prisma.emailChange.updateMany({ data: { codesExpireAt: new Date(Date.now() - 1000) } });
    const r = await post("/v1/me/email-change/confirm", cookie).send({
      oldCode: mailer.lastChangeCodeFor(oldEmail),
      newCode: mailer.lastChangeCodeFor(newEmail),
    });
    expect(r.body.code).toBe("code_expired");
  });

  it("e-mail de outra conta: responde igual (202), não manda código e a troca nunca confirma", async () => {
    const other = freshEmail();
    await login(other);
    const oldEmail = freshEmail();
    const cookie = await login(oldEmail);

    const r = await requestChange(cookie, other);
    expect(r.status).toBe(202);
    expect(r.body).toEqual({ expiresInSeconds: 600 });
    expect(mailer.lastChangeCodeFor(other)).toBeUndefined();
    expect(noticesTo(other).at(-1)!.message).toContain("já é de outra conta");

    // Sem o código do e-mail novo, não há como confirmar.
    const guess = await post("/v1/me/email-change/confirm", cookie).send({
      oldCode: mailer.lastChangeCodeFor(oldEmail),
      newCode: "123456",
    });
    expect(guess.body.code).toBe("invalid_code");
  });

  it("o código da troca diz para qual e-mail é, e não é o código de entrada", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const cookie = await login(oldEmail);
    const loginCodes = mailer.sent.length;
    await requestChange(cookie, newEmail);
    expect(mailer.sent.length).toBe(loginCodes);
    expect(mailer.changeCodes.filter((m) => m.to === oldEmail).at(-1)!.newEmail).toBe(newEmail);
  });

  it("recusa o mesmo e-mail e uma segunda troca marcada", async () => {
    const oldEmail = freshEmail();
    const cookie = await login(oldEmail);
    expect((await requestChange(cookie, oldEmail.toUpperCase())).body.code).toBe("same_email");

    const newEmail = freshEmail("novo-endereco");
    expect((await requestChange(cookie, newEmail)).status).toBe(202);
    await post("/v1/me/email-change/confirm", cookie)
      .send({
        oldCode: mailer.lastChangeCodeFor(oldEmail),
        newCode: mailer.lastChangeCodeFor(newEmail),
      })
      .expect(200);
    const second = await requestChange(cookie, freshEmail("outro"));
    expect(second.status).toBe(409);
    expect(second.body.code).toBe("email_change_pending");
  });

  it("quando a troca acontece, os outros aparelhos saem e o que confirmou fica", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const otherDevice = await login(oldEmail);
    const { cookie } = await schedule(oldEmail, newEmail);
    await passTheWait();
    expect((await http().get("/v1/me").set("Cookie", cookie)).status).toBe(200);
    const kicked = await http().get("/v1/me").set("Cookie", otherDevice);
    expect(kicked.status).toBe(401);
    expect(kicked.body.code).toBe("session_revoked");
  });

  it("e-mail fora do ar na hora de aplicar não derruba o /me, e a troca de outra conta não é aplicada", async () => {
    const mine = await schedule(freshEmail(), freshEmail("novo-endereco"));
    const theirsOld = freshEmail();
    const theirs = await schedule(theirsOld, freshEmail("novo-endereco"));
    await passTheWait();

    const pending = () =>
      prisma.emailChange.count({
        where: {
          effectiveAt: { lte: new Date() },
          completedAt: null,
          cancelledAt: null,
          failedReason: null,
        },
      });
    const before = await pending();

    const original = mailer.sendAccountNotice.bind(mailer);
    mailer.sendAccountNotice = () => Promise.reject(new Error("e-mail fora do ar"));
    try {
      const me = await http().get("/v1/me").set("Cookie", mine.cookie);
      expect(me.status).toBe(200);
      expect(me.body.email).toMatch(/^novo-endereco/);
    } finally {
      mailer.sendAccountNotice = original;
    }
    // Só a troca desta conta foi aplicada; a da outra espera ela mesma usar a API.
    expect(await pending()).toBe(before - 1);
    const theirsMe = await http().get("/v1/me").set("Cookie", theirs.cookie);
    expect(theirsMe.body.email).not.toBe(theirsOld);
    expect(await pending()).toBe(before - 2);
  });

  it("pedir de novo antes de 60 s dá 429", async () => {
    const cookie = await login(freshEmail());
    expect((await requestChange(cookie, freshEmail("novo-endereco"))).status).toBe(202);
    const r = await post("/v1/me/email-change", cookie).send({
      newEmail: freshEmail("novo-endereco"),
    });
    expect(r.status).toBe(429);
    expect(Number(r.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("se o e-mail novo virar conta de outra pessoa na espera, não troca e avisa", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const { cookie } = await schedule(oldEmail, newEmail);
    await login(newEmail);

    await passTheWait();
    expect((await http().get("/v1/me").set("Cookie", cookie)).body.email).toBe(oldEmail);
    expect(noticesTo(oldEmail).at(-1)!.message).toContain("já é de outra conta");
  });

  it("só com login, e cada pessoa só vê e cancela a própria troca", async () => {
    expect((await http().get("/v1/me/email-change")).status).toBe(401);
    const mine = await schedule(freshEmail(), freshEmail("novo-endereco"));
    const theirs = await login(freshEmail());
    expect((await http().get("/v1/me/email-change").set("Cookie", theirs)).body.item).toBeNull();
    const cancel = await http()
      .delete("/v1/me/email-change")
      .set("X-Requested-With", "rumo")
      .set("Cookie", theirs);
    expect(cancel.status).toBe(404);
    expect(
      (await http().get("/v1/me/email-change").set("Cookie", mine.cookie)).body.item.status,
    ).toBe("scheduled");
  });

  it("guarda o e-mail novo cifrado e só o hash dos códigos", async () => {
    const oldEmail = freshEmail();
    const newEmail = freshEmail("novo-endereco");
    const cookie = await login(oldEmail);
    expect((await requestChange(cookie, newEmail)).status).toBe(202);
    const rows = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM email_changes
      WHERE encode(new_email_ciphertext, 'escape') LIKE ${"%" + newEmail + "%"}
         OR encode(old_code_hash, 'escape') LIKE ${"%" + mailer.lastChangeCodeFor(oldEmail) + "%"}`;
    expect(Number(rows[0]!.n)).toBe(0);
  });
});
