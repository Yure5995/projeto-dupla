import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CPF_CONTEXT } from "../src/auth/auth.constants";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { Prisma } from "../src/generated/prisma/client";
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
  });
  expect(entry.status).toBe(201);
  return { user, entryId: entry.body.id as string };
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
    expect(await t.prisma.account.count({ where: { spaceId } })).toBe(0);
    expect(await t.prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect(await t.prisma.consent.count({ where: { userId: user.id } })).toBe(0);
    expect(await t.prisma.loginCode.count({ where: { emailHash } })).toBe(0);
    expect((await user.get("/v1/me")).status).toBe(401);
    // O CPF sai junto e fica livre para um cadastro novo.
    const cpfHash = FieldCipher.fromEnv(readEnv()).blindIndex(user.cpf, CPF_CONTEXT);
    expect(await t.prisma.user.count({ where: { cpfHash } })).toBe(0);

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
