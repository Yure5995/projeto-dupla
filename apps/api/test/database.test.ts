import "reflect-metadata";

import { Test } from "@nestjs/testing";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AnalyticsModule } from "../src/analytics/analytics.module";
import { assertSafeEvent, UsageEventsService } from "../src/analytics/usage-events.service";
import { FieldCipher, normalizeEmail } from "../src/common/crypto/field-cipher";
import { DatabaseModule } from "../src/database/database.module";
import { PrismaService } from "../src/database/prisma.service";
import { runPrisma } from "./global-setup";

const url = process.env.TEST_DATABASE_URL!;
let prisma: PrismaService;
let cipher: FieldCipher;
let events: UsageEventsService;
let close: () => Promise<void>;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [DatabaseModule, AnalyticsModule],
  }).compile();
  prisma = moduleRef.get(PrismaService);
  cipher = moduleRef.get(FieldCipher);
  events = moduleRef.get(UsageEventsService);
  close = () => moduleRef.close();
});

afterAll(async () => {
  await close();
});

async function createUser(email: string) {
  const normalized = normalizeEmail(email);
  return prisma.user.create({
    data: {
      emailCiphertext: cipher.encrypt(normalized, "users.email"),
      emailHash: cipher.blindIndex(normalized, "users.email"),
    },
  });
}

describe("banco (M0-06)", () => {
  it("as migrações batem com o schema (nada esquecido sem migração)", async () => {
    const diff = await runPrisma(
      [
        "migrate",
        "diff",
        "--from-config-datasource",
        "--to-schema",
        "prisma/schema",
        "--exit-code",
      ],
      url,
    );
    expect(diff.status, diff.output).toBe(0);
  });

  it("guarda o e-mail cifrado e acha pelo índice cego", async () => {
    const user = await createUser("Bia@Exemplo.com");
    const raw = await prisma.$queryRaw<{ email_ciphertext: Uint8Array }[]>`
      SELECT email_ciphertext FROM users WHERE id = ${user.id}::uuid`;
    expect(Buffer.from(raw[0]!.email_ciphertext).toString("utf8")).not.toContain("bia@");

    const found = await prisma.user.findUnique({
      where: { emailHash: cipher.blindIndex(normalizeEmail(" bia@exemplo.com"), "users.email") },
    });
    expect(found?.id).toBe(user.id);
    expect(cipher.decrypt(found!.emailCiphertext, "users.email")).toBe("bia@exemplo.com");
  });

  it("não deixa dois cadastros com o mesmo e-mail", async () => {
    await createUser("caio@exemplo.com");
    await expect(createUser("CAIO@exemplo.com")).rejects.toThrow();
  });

  it("guarda aceites com versão do documento e apaga junto com a conta", async () => {
    const user = await createUser("duda@exemplo.com");
    await prisma.consent.createMany({
      data: [
        { userId: user.id, kind: "terms", documentVersion: "2026-12" },
        { userId: user.id, kind: "adult_declaration", documentVersion: "2026-12" },
      ],
    });
    expect(await prisma.consent.count({ where: { userId: user.id } })).toBe(2);
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.consent.count({ where: { userId: user.id } })).toBe(0);
  });

  it("grava evento de uso sem dado pessoal", async () => {
    await events.track("goal_created", { kind: "car", months: 24 });
    // O banco de teste é um só para todos os arquivos: pega o último gravado, não o primeiro.
    const saved = await prisma.usageEvent.findFirst({
      where: { name: "goal_created" },
      orderBy: { id: "desc" },
    });
    expect(saved?.properties).toEqual({ kind: "car", months: 24 });
  });

  it("recusa evento com dado pessoal", () => {
    expect(() => assertSafeEvent("signup", { email: "x" })).toThrow();
    expect(() => assertSafeEvent("signup", { userId: "1" })).toThrow();
    expect(() => assertSafeEvent("signup", { origin: "ana@exemplo.com" })).toThrow();
    expect(() => assertSafeEvent("signup", { origin: "123.456.789-09" })).toThrow();
    expect(() => assertSafeEvent("Signup Feito", {})).toThrow();
  });
});

describe("usuário do banco com o mínimo de permissão (RNF-SEG-15)", () => {
  async function asAppRole<T>(sql: string): Promise<T> {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SET LOCAL ROLE rumo_app");
      const result = await client.query(sql);
      return result.rows as T;
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      await client.end();
    }
  }

  it("lê e escreve dados", async () => {
    await expect(asAppRole("SELECT count(*) FROM users")).resolves.toBeDefined();
    await expect(
      asAppRole("INSERT INTO usage_events (name) VALUES ('role_check')"),
    ).resolves.toBeDefined();
  });

  it("não cria nem apaga tabela", async () => {
    await expect(asAppRole("CREATE TABLE intrusa (id int)")).rejects.toThrow(/permission denied/);
    await expect(asAppRole("DROP TABLE users")).rejects.toThrow(/must be owner|permission denied/);
  });

  it("grava o segundo fator, mas não cria admin nem devolve um papel retirado (M7-02)", async () => {
    await expect(
      asAppRole("UPDATE admins SET failed_attempts = 0, totp_secret_ciphertext = NULL"),
    ).resolves.toBeDefined();
    for (const sql of [
      "INSERT INTO admins (id, user_id) SELECT id, id FROM users",
      "UPDATE admins SET revoked_at = NULL",
      "UPDATE admins SET user_id = id",
      "DELETE FROM admins",
    ]) {
      await expect(asAppRole(sql), sql).rejects.toThrow(/permission denied/);
    }
  });

  it("não mexe no histórico de migrações", async () => {
    await expect(asAppRole("SELECT * FROM _prisma_migrations")).rejects.toThrow(
      /permission denied/,
    );
  });
});
