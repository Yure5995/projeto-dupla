import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

// Banco de teste: Postgres de verdade (PGlite) rodando dentro do Node, sem Docker.
// Funciona igual no Mac, no Windows e no CI. Cada `pnpm test` começa com o banco vazio.

const apiDir = path.resolve(__dirname, "..");

/**
 * Roda o CLI do Prisma pelo próprio Node, para funcionar no Windows sem shell.
 * Assíncrono de propósito: o banco de teste roda neste mesmo processo e precisa continuar respondendo.
 */
export function runPrisma(
  args: string[],
  databaseUrl: string,
): Promise<{ status: number | null; output: string }> {
  const require = createRequire(path.join(apiDir, "package.json"));
  const cli = require.resolve("prisma/build/index.js");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], {
      cwd: apiDir,
      env: { ...process.env, MIGRATION_DATABASE_URL: databaseUrl, DATABASE_URL: databaseUrl },
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("error", reject);
    child.on("close", (status) => resolve({ status, output }));
  });
}

export default async function setup(): Promise<() => Promise<void>> {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1", maxConnections: 20 });
  await server.start();
  const { port } = (server as unknown as { server: { address(): AddressInfo } }).server.address();
  const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;

  const migrate = await runPrisma(["migrate", "deploy"], url);
  if (migrate.status !== 0)
    throw new Error(`Migração falhou no banco de teste:\n${migrate.output}`);
  await db.exec(readFileSync(path.join(apiDir, "prisma/sql/app-role.sql"), "utf8"));

  // Herdado pelos processos dos testes. Chaves aleatórias: nenhuma chave fica no git.
  process.env.TEST_DATABASE_URL = url;
  process.env.DATABASE_URL = url;
  process.env.DATA_ENCRYPTION_KEYS = `1:${randomBytes(32).toString("base64")}`;
  process.env.DATA_ENCRYPTION_CURRENT_KEY = "1";
  process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64");
  process.env.SESSION_TOKEN_KEY = randomBytes(32).toString("base64");

  return async () => {
    await server.stop();
    await db.close();
  };
}
