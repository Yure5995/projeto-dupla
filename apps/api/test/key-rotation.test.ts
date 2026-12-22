import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { EMAIL_CONTEXT } from "../src/auth/auth.constants";
import {
  aiMessageContext,
  ENCRYPTED_FIELDS,
  notesContext,
  partnerLeadContext,
  totpSecretContext,
} from "../src/common/crypto/encrypted-fields";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { isFullyRotated, rotateEncryptedFields } from "../src/common/crypto/key-rotation";
import type { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { startTestApp, type TestApp } from "./support/test-app";

let t: TestApp;
const index = randomBytes(32);
const oldKey = Buffer.from(process.env.DATA_ENCRYPTION_KEYS!.split(":")[1]!, "base64");
const newKey = randomBytes(32);
const both = new Map([
  [1, oldKey],
  [2, newKey],
]);
const next = new FieldCipher(both, 2, index);
const onlyNew = new FieldCipher(new Map([[2, newKey]]), 2, index);
const back = new FieldCipher(both, 1, index);

beforeAll(async () => {
  t = await startTestApp();
});

afterAll(async () => {
  // Os outros arquivos usam o mesmo banco com a chave 1.
  await rotateEncryptedFields(t.prisma, back, { write: true });
  await t.close();
});

const KEY = "rotacao-de-chave-01";

async function seed() {
  const user = await t.signIn("rotacao");
  const account = await user
    .post("/v1/accounts")
    .send({ name: "Conta", kind: "checking", openingBalance: 0, openingDate: "2026-12-01" });
  const body = {
    kind: "expense",
    amount: 1_000,
    date: "2026-12-04",
    accountId: account.body.id as string,
    notes: "consulta com a psicóloga",
  };
  const created = await user.post("/v1/entries").set("Idempotency-Key", KEY).send(body);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return { user, body, entryId: created.body.id as string };
}

describe("campos cifrados (RNF-SEG-02)", () => {
  it("toda coluna *_ciphertext está na lista da rotação", async () => {
    const columns = await t.prisma.$queryRaw<{ name: string }[]>`
      SELECT table_name || '.' || column_name AS name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name LIKE '%ciphertext%'`;
    const listed = ENCRYPTED_FIELDS.map((f) => f.name);
    expect(columns.length).toBeGreaterThan(0);
    for (const { name } of columns) expect(listed).toContain(name);
  });

  it("a resposta da idempotência não guarda a observação em texto puro, e repete igual", async () => {
    const { user, body, entryId } = await seed();
    const [row] = await t.prisma.$queryRaw<{ raw: string }[]>`
      SELECT response_body::text AS raw FROM idempotency_keys WHERE user_id = ${user.id}::uuid`;
    expect(row!.raw).not.toContain("psic");
    expect(row!.raw).not.toContain(entryId);
    const again = await user.post("/v1/entries").set("Idempotency-Key", KEY).send(body);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body).toMatchObject({ id: entryId, notes: body.notes });
  });

  it("repete a resposta guardada antes da criptografia", async () => {
    const { user, body } = await seed();
    await t.prisma.idempotencyKey.updateMany({
      where: { userId: user.id },
      data: { responseBody: { id: "antiga" } },
    });
    const again = await user.post("/v1/entries").set("Idempotency-Key", KEY).send(body);
    expect(again.body).toEqual({ id: "antiga" });
  });
});

describe("rotação da chave (RNF-SEG-02)", () => {
  it("só conferir não grava nada e mostra o que falta", async () => {
    const { user } = await seed();
    const reports = await rotateEncryptedFields(t.prisma, next, { write: false });
    expect(reports.every((r) => r.rotated === 0 && r.failedIds.length === 0)).toBe(true);
    expect(reports.find((r) => r.field === "users.email_ciphertext")!.pending).toBeGreaterThan(0);
    expect(isFullyRotated(reports)).toBe(false);
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.emailCiphertext[0]).toBe(1);
  });

  it("cifra tudo com a chave nova, sem mexer no lançamento, e a antiga pode sair", async () => {
    const { user, body, entryId } = await seed();
    await t.prisma.emailChange.create({
      data: {
        userId: user.id,
        newEmailCiphertext: back.encrypt("nova@exemplo.com", EMAIL_CONTEXT),
        newEmailHash: randomBytes(32),
        oldCodeHash: randomBytes(32),
        newCodeHash: randomBytes(32),
        codesExpireAt: new Date(),
      },
    });
    const owner = { user: { connect: { id: user.id } } };
    const partner = await t.prisma.partner.create({
      data: { key: "rotacao", kind: "consortium", name: "Rotação Teste", fictitious: true },
    });
    const toPartner = { ...owner, partner: { connect: { id: partner.id } } };
    const lead = await t.prisma.partnerLead.create({
      data: {
        ...toPartner,
        consent: { create: { ...toPartner, items: ["name" as const], textVersion: "teste" } },
        planId: partner.id,
        path: "consortium",
        payloadCiphertext: back.encrypt("enviado", partnerLeadContext(user.id)),
      },
    });
    await t.prisma.admin.create({
      data: {
        userId: user.id,
        totpSecretCiphertext: back.encrypt("SEGREDOFICTICIO", totpSecretContext(user.id)),
      },
    });
    const conversation = await t.prisma.aiConversation.create({
      data: {
        ...owner,
        messages: {
          create: {
            ...owner,
            position: 1,
            role: "user",
            contentCiphertext: back.encrypt("quanto gastei?", aiMessageContext(user.id)),
          },
        },
      },
      include: { messages: true },
    });
    const before = await t.prisma.entry.findUniqueOrThrow({ where: { id: entryId } });

    const reports = await rotateEncryptedFields(t.prisma, next, { write: true });
    expect(isFullyRotated(reports)).toBe(true);
    for (const r of reports) expect(r.rotated, r.field).toBeGreaterThan(0);

    const saved = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(onlyNew.decrypt(saved.emailCiphertext, EMAIL_CONTEXT)).toBe(user.email);
    const entry = await t.prisma.entry.findUniqueOrThrow({ where: { id: entryId } });
    expect(onlyNew.decrypt(entry.notesCiphertext!, notesContext(entry.spaceId))).toBe(body.notes);
    const sentLead = await t.prisma.partnerLead.findUniqueOrThrow({ where: { id: lead.id } });
    expect(onlyNew.decrypt(sentLead.payloadCiphertext, partnerLeadContext(user.id))).toBe(
      "enviado",
    );
    const admin = await t.prisma.admin.findUniqueOrThrow({ where: { userId: user.id } });
    expect(onlyNew.decrypt(admin.totpSecretCiphertext!, totpSecretContext(user.id))).toBe(
      "SEGREDOFICTICIO",
    );
    const message = await t.prisma.aiMessage.findUniqueOrThrow({
      where: { id: conversation.messages[0]!.id },
    });
    expect(onlyNew.decrypt(message.contentCiphertext, aiMessageContext(user.id))).toBe(
      "quanto gastei?",
    );
    expect(entry.updatedAt).toEqual(before.updatedAt);
    expect(entry.version).toBe(before.version);

    const withoutOld = await rotateEncryptedFields(t.prisma, onlyNew, { write: false });
    expect(isFullyRotated(withoutOld)).toBe(true);

    const again = await rotateEncryptedFields(t.prisma, next, { write: true });
    expect(again.every((r) => r.rotated === 0)).toBe(true);
    await rotateEncryptedFields(t.prisma, back, { write: true });
    await t.prisma.partnerLead.deleteMany({ where: { partnerId: partner.id } });
    await t.prisma.partnerConsent.deleteMany({ where: { partnerId: partner.id } });
    await t.prisma.partner.delete({ where: { id: partner.id } });
  });

  it("valor que não abre é apontado pelo id, fica como está e não deixa tirar a chave antiga", async () => {
    const { user } = await seed();
    const broken = new FieldCipher(new Map([[1, randomBytes(32)]]), 1, index).encrypt(
      user.email,
      EMAIL_CONTEXT,
    );
    const good = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    await t.prisma.user.update({ where: { id: user.id }, data: { emailCiphertext: broken } });

    const reports = await rotateEncryptedFields(t.prisma, next, { write: true });
    const users = reports.find((r) => r.field === "users.email_ciphertext")!;
    expect(users.failedIds).toEqual([user.id]);
    expect(users.pending).toBe(1);
    expect(isFullyRotated(reports)).toBe(false);
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(Buffer.from(row.emailCiphertext).equals(Buffer.from(broken))).toBe(true);

    await t.prisma.user.update({
      where: { id: user.id },
      data: { emailCiphertext: good.emailCiphertext },
    });
    await rotateEncryptedFields(t.prisma, back, { write: true });
  });

  it("não passa por cima de uma edição feita no meio da rotação", async () => {
    const { user } = await seed();
    const fresh = back.encrypt("editado@exemplo.com", EMAIL_CONTEXT);
    let edited = false;
    // A rotação já leu a linha desta pessoa e vai gravar: antes disso, a API grava um e-mail novo nela.
    // Não serve a primeira gravação qualquer: com mais de um lote de pessoas no banco, esta linha ainda
    // não teria sido lida.
    const racing = {
      $queryRaw: t.prisma.$queryRaw.bind(t.prisma),
      $executeRaw: async (query: Prisma.Sql) => {
        if (!edited && query.values.includes(user.id)) {
          edited = true;
          await t.prisma.user.update({
            where: { id: user.id },
            data: { emailCiphertext: fresh },
          });
        }
        return t.prisma.$executeRaw(query);
      },
    } as unknown as PrismaClient;

    const reports = await rotateEncryptedFields(racing, next, { write: true });
    const row = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(back.decrypt(row.emailCiphertext, EMAIL_CONTEXT)).toBe("editado@exemplo.com");
    expect(reports[0]!.pending).toBe(1);
    await rotateEncryptedFields(t.prisma, back, { write: true });
  });
});
