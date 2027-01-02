import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { CPF_CONTEXT } from "../src/auth/auth.constants";
import { aiMessageContext, partnerLeadContext } from "../src/common/crypto/encrypted-fields";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { Prisma } from "../src/generated/prisma/client";
import { MailDeliveryError } from "../src/mail/mailer";
import { ACCOUNT_DELETION_JOB } from "../src/privacy/account-deletion.service";
import { DATA_REGISTRY } from "../src/privacy/data-registry";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Exportar e apagar a conta (M7-11, RNF-SEG-07, 35, 36, RNF-SEG-19). "Outro usuário não acessa" fica
// no ownership.test.ts.

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  // O banco é o mesmo dos outros arquivos, e o parceiro com pedido não deixa ser apagado.
  await t.prisma.partnerLead.deleteMany();
  await t.prisma.partnerConsent.deleteMany();
  await t.prisma.partner.deleteMany();
  await t.close();
});

async function withData(label: string) {
  const user = await t.signIn(label);
  const bank = await user.post("/v1/accounts").send({
    kind: "checking",
    name: "Banco",
    openingBalance: 100_000,
    openingDate: "2026-11-01",
  });
  expect(bank.status).toBe(201);
  const entry = await user.post("/v1/entries").send({
    kind: "expense",
    amount: 4_590,
    date: "2026-12-05",
    accountId: bank.body.id,
    description: "=SOMA(1;2)",
    notes: "observação secreta",
    storeName: `Loja de ${label}`,
    items: [{ name: `Item de ${label}`, quantityMilli: 532, unitPrice: 5_490 }],
  });
  expect(entry.status).toBe(201);
  return { user, entryId: entry.body.id as string };
}

/** Uma linha em cada tabela que entrou depois da M7-11: meta, plano, lembretes, parceiro, IA e Premium. */
async function withNewerTables(user: TestUser, entryId: string) {
  const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
  const day = new Date("2026-12-05");
  const goal = await t.prisma.goal.create({
    data: { spaceId, kind: "car", target: 5_000_000n, initial: 0n, desiredMonth: "2028-12" },
  });
  const partner = await t.prisma.partner.create({
    data: {
      key: randomUUID(),
      name: "Parceiro Teste",
      kind: "consortium",
      fictitious: true,
      contactEmail: "contato@parceiro.test",
    },
  });
  const plan = await t.prisma.plan.create({
    data: {
      goalId: goal.id,
      path: "consortium",
      partnerId: partner.id,
      inputs: {},
      snapshot: {},
      motorVersion: "0.0.0",
    },
  });
  const consent = await t.prisma.partnerConsent.create({
    data: { userId: user.id, partnerId: partner.id, items: ["name"], textVersion: "2026-12-18" },
  });
  await t.prisma.partnerLead.create({
    data: {
      userId: user.id,
      partnerId: partner.id,
      consentId: consent.id,
      planId: plan.id,
      path: "consortium",
      payloadCiphertext: t.app
        .get(FieldCipher)
        .encrypt(
          JSON.stringify({ to: "contato@parceiro.test", data: { name: `Nome de ${user.id}` } }),
          partnerLeadContext(user.id),
        ),
    },
  });
  await t.prisma.subscriptionDismissal.create({ data: { spaceId, key: "pag netflix" } });
  await t.prisma.billReminder.create({ data: { entryId, dueOn: day, userId: user.id } });
  await t.prisma.goalReminder.create({
    data: { goalId: goal.id, month: "2026-12", userId: user.id },
  });
  await t.prisma.reminderPreference.create({
    data: { userId: user.id, kind: "bill", enabled: false, channel: "email", hour: 9 },
  });
  await t.prisma.reminderFailure.create({
    data: { userId: user.id, kind: "bill", failedAt: day },
  });
  await t.prisma.aiUserSpendDay.create({
    data: { userId: user.id, day, spentMicros: 1_500n, requests: 1 },
  });
  await t.prisma.aiConversation.create({
    data: {
      userId: user.id,
      messageCount: 1,
      messages: {
        create: {
          userId: user.id,
          position: 1,
          role: "user",
          contentCiphertext: t.app
            .get(FieldCipher)
            .encrypt(`Pergunta de ${user.id}`, aiMessageContext(user.id)),
        },
      },
    },
  });
  await t.prisma.aiMessageDay.create({ data: { userId: user.id, day, count: 1 } });
  await t.prisma.premiumInterest.create({
    data: { userId: user.id, month: new Date("2026-12-01") },
  });
  await t.prisma.activityMark.create({ data: { userId: user.id, mark: "path_change" } });
  return { spaceId, goalId: goal.id };
}

/** Quantas linhas ainda têm o id em alguma coluna, tabela por tabela, direto do catálogo do banco. */
async function rowsWith(column: string, id: string): Promise<string[]> {
  const columns = await t.prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
    SELECT table_name::text, column_name::text FROM information_schema.columns
    WHERE table_schema = 'public' AND data_type = 'uuid' AND column_name LIKE ${`%${column}`}`;
  expect(columns.length).toBeGreaterThan(5);
  const found: string[] = [];
  for (const c of columns) {
    const [row] = await t.prisma.$queryRaw<{ n: bigint }[]>(
      Prisma.sql`SELECT count(*) AS n FROM ${Prisma.raw(`"${c.table_name}"`)}
                 WHERE ${Prisma.raw(`"${c.column_name}"`)} = ${id}::uuid`,
    );
    if (row!.n > 0n) found.push(c.table_name);
  }
  return [...new Set(found)].sort();
}

async function code(user: TestUser, purpose: "data_export" | "account_deletion") {
  await t.prisma.identityConfirmation.updateMany({
    where: { userId: user.id },
    data: { createdAt: new Date(Date.now() - 120_000) },
  });
  expect((await user.post("/v1/me/identity-code").send({ purpose })).status).toBe(202);
  return t.mailer.lastIdentityCodeFor(user.email, purpose)!;
}

describe("registro das tabelas (combinado do M0)", () => {
  it("toda tabela do banco está no registro de exportação e exclusão", () => {
    expect(Object.keys(DATA_REGISTRY).sort()).toEqual(Object.values(Prisma.ModelName).sort());
    for (const [table, policy] of Object.entries(DATA_REGISTRY)) {
      if (policy.export === "none" || policy.erase === "kept") {
        expect(policy.note, `${table} precisa do motivo`).toBeTruthy();
      }
    }
  });

  it("toda tabela exportável aparece no arquivo", async () => {
    const { user } = await withData("registro");
    const file = await user.post("/v1/me/export").send({ code: await code(user, "data_export") });
    const tables = Object.keys((JSON.parse(file.text) as { tables: object }).tables).sort();
    const expected = Object.entries(DATA_REGISTRY)
      .filter(([, p]) => p.export !== "none")
      .map(([name]) => name)
      .sort();
    expect(tables).toEqual(expected);
  });
});

describe("exportar os dados (RNF-SEG-36)", () => {
  it("leva plano, lembretes, parceiros, conversas com a IA e Premium, só os da pessoa", async () => {
    const { user: ana, entryId } = await withData("novas-ana");
    const { user: bia, entryId: biaEntry } = await withData("novas-bia");
    const { spaceId } = await withNewerTables(ana, entryId);
    await withNewerTables(bia, biaEntry);
    // Espaço dividido: a Bia também foi lembrada da conta da Ana.
    await t.prisma.spaceMember.create({ data: { spaceId, userId: bia.id, role: "member" } });
    await t.prisma.billReminder.create({
      data: { entryId, dueOn: new Date("2026-12-06"), userId: bia.id },
    });

    const file = await ana.post("/v1/me/export").send({ code: await code(ana, "data_export") });
    const { tables } = JSON.parse(file.text) as { tables: Record<string, object[]> };
    for (const table of [
      "Plan",
      "SubscriptionDismissal",
      "BillReminder",
      "GoalReminder",
      "ReminderPreference",
      "ReminderFailure",
      "PartnerConsent",
      "PartnerLead",
      "AiUserSpendDay",
      "AiConversation",
      "AiMessage",
      "AiMessageDay",
      "PremiumInterest",
    ]) {
      expect(tables[table], table).toHaveLength(1);
    }
    expect(tables.PartnerLead![0]).toMatchObject({
      partnerName: "Parceiro Teste",
      sentData: { name: `Nome de ${ana.id}` },
    });
    expect(file.text).not.toContain("contato@parceiro.test");
    expect(file.text).not.toContain(`Nome de ${bia.id}`);
    expect(tables.ActivityMark).toContainEqual(
      expect.objectContaining({ userId: ana.id, mark: "path_change" }),
    );
    // A conversa com o assistente sai com o texto aberto, só a da pessoa.
    expect(tables.AiMessage![0]).toMatchObject({ content: `Pergunta de ${ana.id}`, role: "user" });
    expect(file.text).not.toContain(`Pergunta de ${bia.id}`);
    expect(tables.BillReminder![0]).toMatchObject({ userId: ana.id });
  });

  it("e-mail que não sai: 502, dá para pedir de novo na hora e o código não vale", async () => {
    const { user } = await withData("sem-envio");
    const send = vi
      .spyOn(t.mailer, "sendIdentityCode")
      .mockRejectedValueOnce(new MailDeliveryError(403, "validation_error"));
    const failed = await user.post("/v1/me/identity-code").send({ purpose: "data_export" });
    expect(failed.status).toBe(502);
    expect(failed.body.code).toBe("email_not_sent");
    const unsent = send.mock.calls[0]![1];
    expect((await user.post("/v1/me/export").send({ code: unsent })).status).toBe(400);
    send.mockRestore();

    // Sem esperar os 60 segundos; depois de um envio certo, a espera volta.
    const again = () => user.post("/v1/me/identity-code").send({ purpose: "data_export" });
    expect((await again()).status).toBe(202);
    expect((await again()).status).toBe(429);
    // A tentativa que falhou conta no limite do dia.
    expect(await t.prisma.identityConfirmation.count({ where: { userId: user.id } })).toBe(2);
  });

  it("só com o código novo do e-mail; o código vale para um arquivo", async () => {
    const { user } = await withData("exporta");
    expect((await user.post("/v1/me/export").send({ code: "123456" })).status).toBe(400);
    const right = await code(user, "data_export");
    const wrong = right === "000000" ? "111111" : "000000";
    expect((await user.post("/v1/me/export").send({ code: wrong })).body.code).toBe("invalid_code");
    const file = await user.post("/v1/me/export").send({ code: right });
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toContain("application/json");
    expect(file.headers["content-disposition"]).toMatch(/rumo-meus-dados-.*\.json/);
    expect(file.headers["cache-control"]).toBe("no-store");
    expect((await user.post("/v1/me/export").send({ code: right })).status).toBe(400);

    const data = JSON.parse(file.text) as {
      format: string;
      tables: Record<string, Record<string, unknown>[]>;
    };
    expect(data.format).toBe("rumo-export/1");
    expect(data.tables.User![0]).toMatchObject({
      id: user.id,
      email: user.email,
      cpf: user.cpf,
    });
    // Loja e itens da compra (#441): os da pessoa, e só os dela.
    expect(data.tables.Store).toEqual([expect.objectContaining({ name: "Loja de exporta" })]);
    expect(data.tables.EntryItem).toEqual([
      expect.objectContaining({ name: "Item de exporta", quantityMilli: 532 }),
    ]);
    expect(data.tables.Entry!.find((e) => e.notes)).toMatchObject({
      notes: "observação secreta",
      description: "=SOMA(1;2)",
    });
    expect(file.text).not.toMatch(/Ciphertext|Hash"/);
    expect(
      (await t.prisma.securityEvent.findMany({ where: { userId: user.id, kind: "data_exported" } }))
        .length,
    ).toBe(1);
  });

  it("CSV numa planilha só, protegido contra fórmula", async () => {
    const { user } = await withData("exporta-csv");
    const file = await user
      .post("/v1/me/export")
      .send({ code: await code(user, "data_export"), format: "csv" });
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toContain("text/csv");
    const lines = file.text.split("\r\n");
    expect(lines[0]).toBe(`${String.fromCharCode(0xfeff)}Tabela;Registro;Campo;Valor`);
    expect(lines).toContain(`User;${user.id};email;${user.email}`);
    expect(lines.some((line) => line.startsWith(`User;${user.id};cpf;`))).toBe(true);
    expect(file.text).toContain(`;description;"'=SOMA(1;2)"`);
  });
});

describe("apagar a conta (RNF-SEG-35, RNF-SEG-19)", () => {
  it("código, 24 h de espera com aviso, cancelar e confirmar de novo", async () => {
    const { user } = await withData("cancela");
    const before = Date.now();
    const confirm = await user
      .post("/v1/me/deletion")
      .send({ code: await code(user, "account_deletion") });
    expect(confirm.status).toBe(200);
    const effectiveAt = new Date(confirm.body.effectiveAt).getTime();
    expect(effectiveAt - before).toBeGreaterThanOrEqual(24 * 3_600_000 - 5000);
    const notices = () => t.mailer.accountNotices.filter((n) => n.to === user.email);
    expect(notices().at(-1)!.message).toContain("cancelar");
    expect((await user.get("/v1/me/deletion")).body.status).toBe("scheduled");

    // Já marcada: não pede outro código.
    await t.prisma.identityConfirmation.updateMany({
      where: { userId: user.id },
      data: { createdAt: new Date(Date.now() - 120_000) },
    });
    expect(
      (await user.post("/v1/me/identity-code").send({ purpose: "account_deletion" })).status,
    ).toBe(409);

    expect((await user.del("/v1/me/deletion")).status).toBe(204);
    expect(notices().at(-1)!.message).toContain("cancelada");
    expect((await user.get("/v1/me/deletion")).body).toEqual({ status: "none", effectiveAt: null });

    // Cancelada antes das 24 h, nada é apagado.
    await t.prisma.identityConfirmation.updateMany({
      where: { userId: user.id },
      data: { effectiveAt: new Date(Date.now() - 1000) },
    });
    await t.app.get(SchedulerService).runNow(ACCOUNT_DELETION_JOB);
    expect((await user.get("/v1/me")).status).toBe(200);
  });

  it("depois das 24 h apaga a conta e tudo do espaço; fica só o log de auditoria", async () => {
    const { user, entryId } = await withData("apaga");
    await withNewerTables(user, entryId);
    const spaceId = (await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } }))
      .spaceId;
    const emailHash = (await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).emailHash;
    await user.post("/v1/me/deletion").send({ code: await code(user, "account_deletion") });

    // Antes de vencer, a rodada não apaga.
    await t.app.get(SchedulerService).runNow(ACCOUNT_DELETION_JOB);
    expect(await t.prisma.user.count({ where: { id: user.id } })).toBe(1);

    await t.prisma.identityConfirmation.updateMany({
      where: { userId: user.id, effectiveAt: { not: null } },
      data: { effectiveAt: new Date(Date.now() - 1000) },
    });
    expect(await t.app.get(SchedulerService).runNow(ACCOUNT_DELETION_JOB)).toBe(true);

    expect(await t.prisma.user.count({ where: { id: user.id } })).toBe(0);
    expect(await t.prisma.space.count({ where: { id: spaceId } })).toBe(0);
    expect(await t.prisma.entry.count({ where: { id: entryId } })).toBe(0);
    expect(await t.prisma.entryItem.count({ where: { entryId } })).toBe(0);
    expect(await t.prisma.account.count({ where: { spaceId } })).toBe(0);
    expect(await t.prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect(await t.prisma.consent.count({ where: { userId: user.id } })).toBe(0);
    expect(await t.prisma.loginCode.count({ where: { emailHash } })).toBe(0);
    expect((await user.get("/v1/me")).status).toBe(401);
    // O CPF sai junto e fica livre para um cadastro novo.
    const cpfHash = FieldCipher.fromEnv(readEnv()).blindIndex(user.cpf, CPF_CONTEXT);
    expect(await t.prisma.user.count({ where: { cpfHash } })).toBe(0);
    // Nenhuma tabela do banco, nem as que ainda vão nascer, guarda o id da pessoa ou do espaço.
    expect(await rowsWith("user_id", user.id)).toEqual(["security_events"]);
    expect(await rowsWith("space_id", spaceId)).toEqual([]);

    const deleted = await t.prisma.securityEvent.findFirst({
      where: { userId: user.id, kind: "account_deleted" },
    });
    expect(deleted?.details).toEqual({ spacesDeleted: 1, spacesLeft: 0 });
    expect(t.mailer.accountNotices.at(-1)).toMatchObject({ to: user.email });
    expect(t.mailer.accountNotices.at(-1)!.message).toContain("apagados");
  });

  it("espaço com outra pessoa fica para ela, sem o id de quem saiu", async () => {
    const { user: ana, entryId } = await withData("divide-ana");
    const bia = await t.signIn("divide-bia");
    const spaceId = (await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: ana.id } }))
      .spaceId;
    await t.prisma.spaceMember.create({ data: { spaceId, userId: bia.id, role: "member" } });
    await t.prisma.entry.update({ where: { id: entryId }, data: { createdByUserId: ana.id } });

    await ana.post("/v1/me/deletion").send({ code: await code(ana, "account_deletion") });
    await t.prisma.identityConfirmation.updateMany({
      where: { userId: ana.id, effectiveAt: { not: null } },
      data: { effectiveAt: new Date(Date.now() - 1000) },
    });
    await t.app.get(SchedulerService).runNow(ACCOUNT_DELETION_JOB);

    expect(await t.prisma.user.count({ where: { id: ana.id } })).toBe(0);
    expect(await t.prisma.space.count({ where: { id: spaceId } })).toBe(1);
    expect(await t.prisma.spaceMember.count({ where: { spaceId } })).toBe(1);
    const entry = await t.prisma.entry.findUniqueOrThrow({ where: { id: entryId } });
    expect(entry.createdByUserId).toBeNull();
  });
});
