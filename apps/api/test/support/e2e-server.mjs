// API de verdade para o teste de ponta a ponta da web (M2-21, RNF-QUA-04): banco PGlite em memória,
// chaves sorteadas na hora e e-mail guardado na memória. Nada vai para o Neon e nenhum e-mail sai.
// Roda depois do build: `pnpm --filter "@rumo/api..." build`. Quem chama é o e2e/api da web.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const apiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(apiDir, "package.json"));
const fromDist = (file) => require(path.join(apiDir, "dist", file));

const apiPort = Number(process.env.E2E_API_PORT);
const mailPort = Number(process.env.E2E_MAIL_PORT);
const webOrigin = process.env.E2E_WEB_ORIGIN;
if (!apiPort || !mailPort || !webOrigin) {
  throw new Error("Faltam E2E_API_PORT, E2E_MAIL_PORT ou E2E_WEB_ORIGIN.");
}

const db = await PGlite.create();
const socket = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1", maxConnections: 20 });
await socket.start();
const { port } = socket.server.address();
const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`;

// Assíncrono de propósito: o banco roda neste mesmo processo e precisa continuar respondendo.
await new Promise((resolve, reject) => {
  const cli = require.resolve("prisma/build/index.js");
  const child = spawn(process.execPath, [cli, "migrate", "deploy"], {
    cwd: apiDir,
    env: { ...process.env, MIGRATION_DATABASE_URL: url, DATABASE_URL: url },
    stdio: "inherit",
  });
  child.on("error", reject);
  child.on("close", (status) =>
    status === 0 ? resolve() : reject(new Error("A migração do banco de teste falhou.")),
  );
});
await db.exec(readFileSync(path.join(apiDir, "prisma/sql/app-role.sql"), "utf8"));

// Definidas antes de carregar a API, que lê as variáveis ao subir. Não lê o apps/api/.env de ninguém.
const key = () => randomBytes(32).toString("base64");
Object.assign(process.env, {
  NODE_ENV: "test",
  LOG_LEVEL: "warn",
  MAIL_TRANSPORT: "memory",
  SCHEDULER_ENABLED: "false",
  DATABASE_URL: url,
  DATA_ENCRYPTION_KEYS: `1:${key()}`,
  DATA_ENCRYPTION_CURRENT_KEY: "1",
  BLIND_INDEX_KEY: key(),
  SESSION_TOKEN_KEY: key(),
  AUTH_COOKIE_PATH_PREFIX: "/api",
  CORS_ORIGINS: webOrigin,
});

// O PGlite tem uma sessão só: com várias conexões, as consultas das telas, que chegam juntas, se
// misturam. Aqui a API usa uma conexão, e o resto espera na fila. Vem antes de carregar a API.
const adapter = createRequire(require.resolve("@prisma/adapter-pg"));
const pg = adapter("pg");
const { Pool } = pg;
pg.Pool = class extends Pool {
  constructor(options) {
    super({ ...options, max: 1 });
  }
};

require("reflect-metadata");
const { NestFactory } = require("@nestjs/core");
const { AppModule } = fromDist("app.module");
const { readEnv } = fromDist("config/env");
const { setupApp } = fromDist("setup-app");
const { Mailer } = fromDist("mail/mailer");
const { AiProvider } = fromDist("ai/ai-provider");

const app = await NestFactory.create(AppModule, { logger: ["error", "warn"] });
setupApp(app, readEnv());

// Os parceiros de teste (M4-11), com valores inventados e e-mails que não entregam a ninguém, pela mesma
// carga do script. Sem eles o comparador só mostra "juntar" e não há a quem encaminhar (M4-07).
const { loadPartners } = fromDist("partners/load-partners");
const { PrismaService } = fromDist("database/prisma.service");
const partners = readFileSync(path.join(apiDir, "prisma/data/partners.test.json"), "utf8");
await loadPartners(app.get(PrismaService), JSON.parse(partners), { production: false });

await app.listen(apiPort, "127.0.0.1");

// A "caixa de entrada" do teste e, em `POST /ia`, as próximas respostas da IA (o provedor falso, M5-08): só
// neste computador, e só existem enquanto o teste roda.
const mailer = app.get(Mailer);
const ai = app.get(AiProvider);
createServer(async (request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://127.0.0.1");
  response.setHeader("Content-Type", "application/json");
  if (request.method === "POST" && pathname === "/ia") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const usage = { inputTokens: 0, outputTokens: 0, costMicros: 1_000n };
    ai.reply(...JSON.parse(body).map((reply) => ({ text: "", toolCalls: [], ...reply, usage })));
    response.end("{}");
    return;
  }
  const email = searchParams.get("email");
  response.end(JSON.stringify({ code: (email && mailer.lastCodeFor(email)) ?? null }));
}).listen(mailPort, "127.0.0.1");
