import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { assertSafeDetails } from "../src/security-audit/security-audit.service";
import { freshEmail, freshIp, startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Log de auditoria de segurança (M7-03, RNF-SEG-10, RNF-SEG-38): o que fica gravado e a tabela que
// só aceita acréscimo, guardando cada linha por no mínimo 6 meses.

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const eventsOf = (userId: string) =>
  t.prisma.securityEvent.findMany({
    where: { userId },
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
  });

describe("o que vai para o log", () => {
  it("conta nova grava o consentimento e a entrada; a volta grava só a entrada", async () => {
    const ana = await t.signIn("ana-auditoria");
    const first = await eventsOf(ana.id);
    expect(first.map((e) => e.kind).sort()).toEqual(["consent_given", "login_succeeded"]);
    const consent = first.find((e) => e.kind === "consent_given")!;
    const login = first.find((e) => e.kind === "login_succeeded")!;
    expect(consent.details).toMatchObject({
      kinds: ["terms", "privacy", "adult_declaration"],
      termsVersion: "2026-12-15",
    });
    expect(login.details).toEqual({ newAccount: true });

    const http = () => t.http().post("/v1/auth/code").set("X-Requested-With", "rumo");
    await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    expect((await http().set("X-Forwarded-For", freshIp()).send({ email: ana.email })).status).toBe(
      202,
    );
    const verify = await t
      .http()
      .post("/v1/auth/verify")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({ email: ana.email, code: t.mailer.lastCodeFor(ana.email), rememberDevice: false });
    expect(verify.status).toBe(200);
    const after = await eventsOf(ana.id);
    expect(after.at(-1)).toMatchObject({ kind: "login_succeeded", details: { newAccount: false } });
  });

  it("código errado grava a falha com o motivo e o id da conta, sem e-mail", async () => {
    const bia = await t.signIn("bia-auditoria");
    await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await t
      .http()
      .post("/v1/auth/code")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({ email: bia.email });
    const right = t.mailer.lastCodeFor(bia.email)!;
    const wrong = right === "000000" ? "111111" : "000000";
    const r = await t
      .http()
      .post("/v1/auth/verify")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({ email: bia.email, code: wrong, rememberDevice: false });
    expect(r.status).toBe(400);
    const failed = (await eventsOf(bia.id)).filter((e) => e.kind === "login_failed");
    expect(failed).toHaveLength(1);
    expect(failed[0]!.details).toEqual({ reason: "wrong_code" });
    expect(JSON.stringify(failed[0]!.details)).not.toContain(bia.email);
  });

  it("falha num e-mail sem conta grava sem id", async () => {
    const email = freshEmail("ninguem");
    const before = await t.prisma.securityEvent.count({
      where: { kind: "login_failed", userId: null },
    });
    const r = await t
      .http()
      .post("/v1/auth/verify")
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .send({ email, code: "123456", rememberDevice: false });
    expect(r.status).toBe(400);
    expect(
      await t.prisma.securityEvent.count({ where: { kind: "login_failed", userId: null } }),
    ).toBe(before + 1);
  });

  it("troca de e-mail grava pedido, confirmação e conclusão; cancelar também fica", async () => {
    const caio = await t.signIn("caio-auditoria");
    const newEmail = freshEmail("caio-novo");
    expect((await caio.post("/v1/me/email-change").send({ newEmail })).status).toBe(202);
    const confirm = await caio.post("/v1/me/email-change/confirm").send({
      oldCode: t.mailer.lastChangeCodeFor(caio.email),
      newCode: t.mailer.lastChangeCodeFor(newEmail),
    });
    expect(confirm.status).toBe(200);
    await t.prisma.emailChange.updateMany({
      where: { userId: caio.id },
      data: { effectiveAt: new Date(Date.now() - 1000) },
    });
    expect((await caio.get("/v1/me")).status).toBe(200);
    const kinds = (await eventsOf(caio.id)).map((e) => e.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "contact_change_requested",
        "contact_change_confirmed",
        "contact_change_completed",
      ]),
    );
    const completed = (await eventsOf(caio.id)).find((e) => e.kind === "contact_change_completed");
    expect(JSON.stringify(completed?.details)).not.toContain(newEmail);

    const dani = await t.signIn("dani-auditoria");
    await dani.post("/v1/me/email-change").send({ newEmail: freshEmail("dani-novo") });
    expect((await dani.del("/v1/me/email-change")).status).toBe(204);
    expect((await eventsOf(dani.id)).map((e) => e.kind)).toContain("contact_change_cancelled");
  });

  it("exportar os lançamentos grava a exportação", async () => {
    const eva = await t.signIn("eva-auditoria");
    expect((await eva.get("/v1/entries/export")).status).toBe(200);
    expect((await eventsOf(eva.id)).at(-1)).toMatchObject({
      kind: "data_exported",
      details: { scope: "entries", format: "csv" },
    });
  });
});

describe("detalhes sem dado pessoal", () => {
  it("aceita ids, motivos e números", () => {
    expect(() =>
      assertSafeDetails({ reason: "wrong_code", newAccount: true, count: 3, kinds: ["terms"] }),
    ).not.toThrow();
    expect(() => assertSafeDetails({ recipientKind: "partner", scope: "entries" })).not.toThrow();
  });

  it("aceita o código de uma linha mesmo com 11 números seguidos, que pareceriam um CPF", () => {
    // Acontecia por acaso com UUID novo: a gravação falhava e a rota respondia 500.
    expect(() =>
      assertSafeDetails({ changeId: "01a28c5d-0810-720c-af36-123456789012" }),
    ).not.toThrow();
    expect(() => assertSafeDetails({ note: "id 123456789012" })).toThrow();
  });

  it("aceita qualquer UUID, sozinho ou em lista", () => {
    const fixed = [
      "12345678-9012-4abc-8def-abcdefabcdef",
      "abcdef12-3456-4789-8012-abcdefabcdef",
      "019b3a5c-1a2b-7c3d-8e4f-a12345678901",
      "019B3A5C-1A2B-7C3D-8E4F-123456789012",
    ];
    const random = Array.from({ length: 5_000 }, () => randomUUID());
    for (const id of [...fixed, ...random]) {
      expect(() => assertSafeDetails({ changeId: id, changeIds: [id] }), id).not.toThrow();
    }
  });

  it("CPF continua barrado: com e sem pontuação, no meio do texto, em lista e junto de um UUID", () => {
    const id = "019b3a5c-1a2b-7c3d-8e4f-a1b2c3d4e5f6";
    for (const value of [
      "12345678909",
      "123.456.789-09",
      "123456789-09",
      "cliente 12345678909 ligou",
      "cliente 123.456.789-09 ligou",
      `${id} 12345678909`,
      `12345678909${id}`,
      `${id}\n12345678909`,
    ]) {
      expect(() => assertSafeDetails({ note: value }), value).toThrow();
      expect(() => assertSafeDetails({ notes: [id, value] }), value).toThrow();
    }
  });

  it("recusa chave ou valor que pareça dado pessoal", () => {
    expect(() => assertSafeDetails({ email: "x" })).toThrow();
    expect(() => assertSafeDetails({ newEmail: "x" })).toThrow();
    expect(() => assertSafeDetails({ ip: "10.0.0.1" })).toThrow();
    expect(() => assertSafeDetails({ clientIp: "10.0.0.1" })).toThrow();
    expect(() => assertSafeDetails({ name: "Ana" })).toThrow();
    expect(() => assertSafeDetails({ note: "ana@exemplo.com" })).toThrow();
    expect(() => assertSafeDetails({ note: "123.456.789-09" })).toThrow();
    expect(() => assertSafeDetails({ note: "x".repeat(65) })).toThrow();
    expect(() => assertSafeDetails({ "Chave Livre": 1 })).toThrow();
  });
});

describe("a tabela só aceita acréscimo (RNF-SEG-38)", () => {
  it("recusa alterar uma linha", async () => {
    const row = await t.prisma.securityEvent.create({ data: { kind: "admin_access" } });
    await expect(
      t.prisma.$executeRawUnsafe(
        `UPDATE security_events SET kind = 'login_failed' WHERE id = '${row.id}'`,
      ),
    ).rejects.toThrow(/só de acréscimo/);
  });

  it("recusa apagar antes de 6 meses e deixa apagar o que já passou disso", async () => {
    const recent = await t.prisma.securityEvent.create({ data: { kind: "admin_access" } });
    await expect(
      t.prisma.$executeRawUnsafe(`DELETE FROM security_events WHERE id = '${recent.id}'`),
    ).rejects.toThrow(/6 meses/);

    const old = await t.prisma.securityEvent.create({
      data: { kind: "admin_access", occurredAt: new Date(Date.now() - 200 * 86_400_000) },
    });
    await expect(
      t.prisma.$executeRawUnsafe(`DELETE FROM security_events WHERE id = '${old.id}'`),
    ).resolves.toBe(1);
  });

  it("recusa esvaziar a tabela", async () => {
    await expect(t.prisma.$executeRawUnsafe("TRUNCATE security_events")).rejects.toThrow(
      /só de acréscimo/,
    );
  });
});
