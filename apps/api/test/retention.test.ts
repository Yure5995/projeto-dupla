import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EMAIL_CONTEXT } from "../src/auth/auth.constants";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { AccountDeletionService } from "../src/privacy/account-deletion.service";
import {
  DATA_RETENTION_JOB,
  DataRetentionService,
  RETENTION_BATCH,
} from "../src/privacy/data-retention.service";
import {
  INACTIVE_ACCOUNTS_JOB,
  InactiveAccountsService,
} from "../src/privacy/inactive-accounts.service";
import { daysAfter, daysBefore, monthsBefore } from "../src/privacy/retention";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { freshEmail, freshIp, startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Limpeza automática (M7-10, RNF-SEG-34): cada prazo logo antes e logo depois do limite, a conta
// parada e o que não pode ser tocado.

let t: TestApp;
let retention: DataRetentionService;
let inactive: InactiveAccountsService;
beforeAll(async () => {
  t = await startTestApp();
  retention = t.app.get(DataRetentionService);
  inactive = t.app.get(InactiveAccountsService);
});
afterAll(async () => {
  await t.close();
});

const second = (date: Date, seconds: number) => new Date(date.getTime() + seconds * 1000);
const longAgo = () => monthsBefore(new Date(), 60);

/** Conta criada direto no banco, com espaço e uma conta de dinheiro, sem sessão nem log de entrada. */
async function makeUser(label: string, data: { createdAt?: Date; lastUsedAt?: Date } = {}) {
  const cipher = t.app.get(FieldCipher);
  const email = freshEmail(label);
  const user = await t.prisma.user.create({
    data: {
      emailCiphertext: cipher.encrypt(email, EMAIL_CONTEXT),
      emailHash: cipher.blindIndex(email, EMAIL_CONTEXT),
      createdAt: data.createdAt ?? longAgo(),
      lastUsedAt: data.lastUsedAt ?? null,
    },
  });
  const space = await t.prisma.space.create({
    data: { members: { create: { userId: user.id } } },
  });
  await t.prisma.account.create({ data: { spaceId: space.id, kind: "checking", name: "Banco" } });
  return { id: user.id, email, spaceId: space.id };
}

const read = (id: string) => t.prisma.user.findUnique({ where: { id } });
const exists = async (id: string) => (await t.prisma.user.count({ where: { id } })) === 1;
const noticesTo = (email: string) => t.mailer.accountNotices.filter((n) => n.to === email);

const session = (userId: string, data: { lastUsedAt: Date; expiresAt: Date; revokedAt?: Date }) =>
  t.prisma.session.create({
    data: {
      userId,
      device: "Chrome no Windows",
      rememberDevice: true,
      ...data,
      refreshTokens: { create: { tokenHash: randomBytes(32), expiresAt: data.expiresAt } },
    },
  });

/** Entra de novo numa conta que já existe, pela API. */
async function logIn(email: string, userAgent = "Chrome") {
  const emailHash = t.app.get(FieldCipher).blindIndex(email, EMAIL_CONTEXT);
  await t.prisma.loginCode.updateMany({
    where: { emailHash },
    data: { createdAt: new Date(Date.now() - 120_000) },
  });
  const post = (url: string) =>
    t.http().post(url).set("X-Requested-With", "rumo").set("X-Forwarded-For", freshIp());
  expect((await post("/v1/auth/code").send({ email })).status).toBe(202);
  const verify = await post("/v1/auth/verify")
    .set("User-Agent", userAgent)
    .send({ email, code: t.mailer.lastCodeFor(email), rememberDevice: true });
  expect(verify.status).toBe(200);
}

describe("prazos", () => {
  it("meses de calendário não passam do fim do mês", () => {
    const at = (iso: string) => new Date(iso);
    expect(monthsBefore(at("2028-02-29T10:00:00Z"), 12)).toEqual(at("2027-02-28T10:00:00Z"));
    expect(monthsBefore(at("2027-03-31T10:00:00Z"), 1)).toEqual(at("2027-02-28T10:00:00Z"));
    expect(monthsBefore(at("2027-01-15T10:00:00Z"), 24)).toEqual(at("2025-01-15T10:00:00Z"));
  });

  it("as duas tarefas estão no agendador", async () => {
    const scheduler = t.app.get(SchedulerService);
    expect(await scheduler.runNow(DATA_RETENTION_JOB)).toBe(true);
    expect(await scheduler.runNow(INACTIVE_ACCOUNTS_JOB)).toBe(true);
  });
});

describe("códigos, sessões e histórico (M7-10)", () => {
  it("código de login some 1 dia depois de vencer", async () => {
    const now = new Date();
    const create = (expiresAt: Date) =>
      t.prisma.loginCode.create({
        data: {
          emailHash: randomBytes(32),
          ipHash: randomBytes(32),
          codeHash: randomBytes(32),
          expiresAt,
        },
      });
    const before = await create(second(daysBefore(now, 1), 1));
    const after = await create(second(daysBefore(now, 1), -1));

    await retention.run(now);

    expect(await t.prisma.loginCode.count({ where: { id: before.id } })).toBe(1);
    expect(await t.prisma.loginCode.count({ where: { id: after.id } })).toBe(0);
  });

  it("apaga mais de um lote na mesma rodada, e rodar de novo não apaga nada", async () => {
    const now = new Date();
    const emailHash = randomBytes(32);
    await t.prisma.loginCode.createMany({
      data: Array.from({ length: RETENTION_BATCH + 1 }, () => ({
        emailHash,
        ipHash: randomBytes(32),
        codeHash: randomBytes(32),
        expiresAt: daysBefore(now, 2),
      })),
    });

    expect((await retention.run(now)).loginCodes).toBeGreaterThan(RETENTION_BATCH);
    expect(await t.prisma.loginCode.count({ where: { emailHash } })).toBe(0);
    expect(await retention.run(now)).toEqual({ loginCodes: 0, sessions: 0, historyEntries: 0 });
  });

  it("sessão encerrada some depois de 30 dias e o último uso fica guardado", async () => {
    const now = new Date();
    const limit = daysBefore(now, 30);
    const ana = await makeUser("ana-sessao");
    const bia = await makeUser("bia-sessao");
    const future = daysAfter(now, 10);
    const newest = daysBefore(now, 40);
    const gone = [
      await session(ana.id, {
        lastUsedAt: newest,
        expiresAt: future,
        revokedAt: second(limit, -1),
      }),
      await session(ana.id, { lastUsedAt: daysBefore(now, 90), expiresAt: second(limit, -1) }),
    ];
    const kept = [
      await session(ana.id, {
        lastUsedAt: daysBefore(now, 35),
        expiresAt: future,
        revokedAt: second(limit, 1),
      }),
      await session(ana.id, { lastUsedAt: daysBefore(now, 35), expiresAt: second(limit, 1) }),
      await session(bia.id, { lastUsedAt: daysBefore(now, 200), expiresAt: future }),
    ];

    await retention.run(now);

    const left = await t.prisma.session.findMany({
      where: { userId: { in: [ana.id, bia.id] } },
      select: { id: true },
    });
    expect(left.map((s) => s.id).sort()).toEqual(kept.map((s) => s.id).sort());
    expect(
      await t.prisma.refreshToken.count({ where: { sessionId: { in: gone.map((s) => s.id) } } }),
    ).toBe(0);
    expect((await read(ana.id))!.lastUsedAt).toEqual(newest);
    expect((await read(bia.id))!.lastUsedAt).toBeNull();
  });

  it("o último uso guardado não anda para trás", async () => {
    const now = new Date();
    const recent = daysBefore(now, 5);
    const ana = await makeUser("ana-recente", { lastUsedAt: recent });
    await session(ana.id, { lastUsedAt: daysBefore(now, 90), expiresAt: daysBefore(now, 60) });

    await retention.run(now);

    expect((await read(ana.id))!.lastUsedAt).toEqual(recent);
  });

  it("sem nenhuma sessão antiga, entrar em aparelho novo continua avisando", async () => {
    const user = await t.signIn("aparelho");
    await t.prisma.session.updateMany({
      where: { userId: user.id },
      data: { revokedAt: daysBefore(new Date(), 31) },
    });
    await retention.run();
    expect(await t.prisma.session.count({ where: { userId: user.id } })).toBe(0);

    await logIn(user.email, "Safari iPhone");

    expect(t.mailer.notices.filter((n) => n.to === user.email)).toHaveLength(1);
  });

  it("histórico de mudanças some depois de 12 meses, em duas rodadas ao mesmo tempo", async () => {
    const now = new Date();
    const limit = monthsBefore(now, 12);
    const ana = await makeUser("ana-historico");
    const bia = await makeUser("bia-historico");
    const log = (spaceId: string, createdAt: Date) =>
      t.prisma.auditLog.create({
        data: {
          spaceId,
          entityType: "entry",
          entityId: randomUUID(),
          action: "update",
          createdAt,
        },
      });
    const old = await log(ana.spaceId, second(limit, -1));
    const young = await log(ana.spaceId, second(limit, 1));
    const other = await log(bia.spaceId, daysBefore(now, 1));

    await Promise.all([retention.run(now), retention.run(now)]);

    const left = await t.prisma.auditLog.findMany({
      where: { spaceId: { in: [ana.spaceId, bia.spaceId] } },
      select: { id: true },
    });
    expect(left.map((r) => r.id).sort()).toEqual([young.id, other.id].sort());
    expect(left.map((r) => r.id)).not.toContain(old.id);
  });
});

describe("conta parada (M7-10)", () => {
  /** Aviso já enviado em `sentAt`, para uma conta que passou dos 24 meses parada. */
  async function warned(label: string, now: Date, sentAt: Date, lastUsedAt?: Date) {
    const user = await makeUser(label, {
      lastUsedAt: lastUsedAt ?? second(monthsBefore(now, 24), -1),
    });
    await t.prisma.user.update({
      where: { id: user.id },
      data: { inactivityNoticeClaimedAt: sentAt, inactivityNoticeSentAt: sentAt },
    });
    return user;
  }

  beforeEach(() => {
    process.env.INACTIVE_ACCOUNT_DELETION_ENABLED = "true";
  });
  afterEach(() => {
    delete process.env.INACTIVE_ACCOUNT_DELETION_ENABLED;
    vi.restoreAllMocks();
  });

  it("vem desligada: nada é avisado nem apagado", async () => {
    delete process.env.INACTIVE_ACCOUNT_DELETION_ENABLED;
    expect(readEnv().INACTIVE_ACCOUNT_DELETION_ENABLED).toBe("false");
    const now = new Date();
    const due = await warned("desligada-vencida", now, daysBefore(now, 31));
    const idle = await makeUser("desligada-parada");
    const sentBefore = t.mailer.accountNotices.length;

    expect(await inactive.run(now)).toEqual({ warned: 0, deleted: 0, failed: 0 });

    expect(await exists(due.id)).toBe(true);
    expect((await read(idle.id))!.inactivityNoticeSentAt).toBeNull();
    expect(t.mailer.accountNotices).toHaveLength(sentBefore);
  });

  it("avisa quando faltam 30 dias, uma vez só, mesmo com duas rodadas juntas", async () => {
    const now = new Date();
    const limit = daysAfter(monthsBefore(now, 24), 30);
    const young = await makeUser("quase", { lastUsedAt: second(limit, 1) });
    const old = await makeUser("avisar", { lastUsedAt: second(limit, -1) });

    await Promise.all([inactive.run(now), inactive.run(now)]);
    expect(noticesTo(young.email)).toHaveLength(0);
    // Duas horas depois, a folga de nova tentativa já passou e o aviso não sai de novo.
    await inactive.run(second(now, 7200));

    expect(noticesTo(old.email)).toHaveLength(1);
    expect(noticesTo(old.email)[0]!.message).toContain(
      daysAfter(now, 30).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    );
    expect((await read(old.id))!.inactivityNoticeSentAt).toEqual(now);
    expect(await exists(old.id)).toBe(true);
  });

  it("uso recente em sessão ou na entrada não conta como parada", async () => {
    const now = new Date();
    const withSession = await makeUser("com-sessao");
    await session(withSession.id, { lastUsedAt: daysBefore(now, 3), expiresAt: daysAfter(now, 9) });
    const withLogin = await makeUser("com-entrada");
    await t.prisma.securityEvent.create({
      data: { kind: "login_succeeded", userId: withLogin.id, occurredAt: daysBefore(now, 3) },
    });
    const justCreated = await makeUser("nova", { createdAt: daysBefore(now, 3) });

    await inactive.run(now);

    for (const user of [withSession, withLogin, justCreated]) {
      expect(noticesTo(user.email)).toHaveLength(0);
    }
  });

  it("só apaga 30 dias depois do aviso e com 24 meses parada, sem tocar em outra conta", async () => {
    const now = new Date();
    const sent = daysBefore(now, 30);
    const due = await warned("apaga", now, second(sent, -1));
    const tooSoon = await warned("aviso-novo", now, second(sent, 1));
    const notYet = await warned(
      "falta-um-segundo",
      now,
      second(sent, -1),
      second(monthsBefore(now, 24), 1),
    );
    const neighbour = await makeUser("vizinha", { lastUsedAt: daysBefore(now, 1) });

    await inactive.run(now);

    expect(await exists(due.id)).toBe(false);
    expect(await t.prisma.space.count({ where: { id: due.spaceId } })).toBe(0);
    expect(await t.prisma.account.count({ where: { spaceId: due.spaceId } })).toBe(0);
    for (const user of [tooSoon, notYet, neighbour]) {
      expect(await exists(user.id)).toBe(true);
      expect(await t.prisma.account.count({ where: { spaceId: user.spaceId } })).toBe(1);
    }
    const event = await t.prisma.securityEvent.findFirst({
      where: { userId: due.id, kind: "account_deleted" },
    });
    expect(event?.details).toEqual({ spacesDeleted: 1, spacesLeft: 0, reason: "inactivity" });
    expect(noticesTo(due.email).at(-1)!.message).toContain("foi apagada");
  });

  it("duas rodadas juntas apagam uma vez só; o espaço dividido fica para a outra pessoa", async () => {
    const now = new Date();
    const gone = await warned("divide-parada", now, daysBefore(now, 31));
    const stays = await makeUser("divide-ativa", { lastUsedAt: daysBefore(now, 1) });
    await t.prisma.spaceMember.create({
      data: { spaceId: gone.spaceId, userId: stays.id, role: "member" },
    });

    await Promise.all([inactive.run(now), inactive.run(now)]);

    expect(await exists(gone.id)).toBe(false);
    expect(await t.prisma.account.count({ where: { spaceId: gone.spaceId } })).toBe(1);
    expect(
      await t.prisma.securityEvent.count({ where: { userId: gone.id, kind: "account_deleted" } }),
    ).toBe(1);
  });

  it("aviso que falhou não vale; a próxima tentativa avisa antes de apagar", async () => {
    const now = new Date();
    const user = await makeUser("sem-email", { lastUsedAt: monthsBefore(now, 30) });
    const send = t.mailer.sendAccountNotice.bind(t.mailer);
    const broken = vi.spyOn(t.mailer, "sendAccountNotice").mockImplementation(async (to, text) => {
      if (to === user.email) throw new Error("e-mail fora do ar");
      await send(to, text);
    });

    expect((await inactive.run(now)).failed).toBeGreaterThan(0);
    expect((await read(user.id))!.inactivityNoticeSentAt).toBeNull();
    broken.mockRestore();

    await inactive.run(daysAfter(now, 31));
    expect(await exists(user.id)).toBe(true);
    expect(noticesTo(user.email)).toHaveLength(1);
  });

  it("aviso velho demais é mandado de novo antes de apagar", async () => {
    const now = new Date();
    const user = await warned("aviso-velho", now, daysBefore(now, 61));

    await inactive.run(now);

    expect(await exists(user.id)).toBe(true);
    expect((await read(user.id))!.inactivityNoticeSentAt).toEqual(now);
    expect(noticesTo(user.email)).toHaveLength(1);
  });

  it("voltar a usar cancela a exclusão", async () => {
    const now = new Date();
    const user = await warned("voltou", now, daysBefore(now, 31));
    await logIn(user.email);

    await inactive.run(new Date());

    expect(await exists(user.id)).toBe(true);
    expect(noticesTo(user.email)).toHaveLength(0);
  });

  it("quem volta entre a busca e a exclusão não é apagado", async () => {
    const now = new Date();
    const user = await warned("voltou-na-hora", now, daysBefore(now, 31));
    const deletion = t.app.get(AccountDeletionService);
    const erase = deletion.eraseAccount.bind(deletion);
    vi.spyOn(deletion, "eraseAccount").mockImplementation(async (userId, options) => {
      if (userId === user.id) {
        await session(userId, { lastUsedAt: now, expiresAt: daysAfter(now, 1) });
      }
      return erase(userId, options);
    });

    await inactive.run(now);

    expect(await exists(user.id)).toBe(true);
    expect(await t.prisma.account.count({ where: { spaceId: user.spaceId } })).toBe(1);
  });
});
