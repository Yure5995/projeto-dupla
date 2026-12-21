import { createInterface } from "node:readline/promises";

import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";

import { ADMIN_TEXTS } from "../admin/admin.texts";
import { grantAdmin, resetSecondFactor, revokeAdmin } from "../admin/manage-admins";
import { SETUP_CODE_TTL_HOURS } from "../admin/setup-code";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaClient } from "../generated/prisma/client";

// Quem é admin do painel (M7-02). Passo a passo: docs/PAINEL-ADMIN.md.
//   node --env-file=<arquivo> dist/scripts/admins.js conceder    dá o papel e mostra o código de cadastro
//   node --env-file=<arquivo> dist/scripts/admins.js redefinir   celular perdido: apaga o segundo fator
//   node --env-file=<arquivo> dist/scripts/admins.js retirar     tira o papel
// Precisa do dono do banco (MIGRATION_DATABASE_URL): o usuário da API não pode mexer em quem é admin.
// Não lê o .env sozinho, para ninguém rodar no banco errado sem perceber.

const T = ADMIN_TEXTS.script;

const Config = z.object({
  MIGRATION_DATABASE_URL: z.string().startsWith("postgres"),
  DATA_ENCRYPTION_KEYS: z.string().min(1),
  DATA_ENCRYPTION_CURRENT_KEY: z.coerce.number().int().min(1).max(255),
  BLIND_INDEX_KEY: z.string().min(1),
});

const say = (line: string) => process.stdout.write(`${line}\n`);

async function main(): Promise<void> {
  const [action, ...rest] = process.argv.slice(2);
  if (!action || !["conceder", "redefinir", "retirar"].includes(action) || rest.length > 0) {
    throw new Error(T.usage);
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error(T.noTerminal);

  const config = Config.safeParse(process.env);
  if (!config.success) {
    const names = config.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Falta ou está errado: ${names}`);
  }
  const cipher = FieldCipher.fromEnv(config.data);
  const url = new URL(config.data.MIGRATION_DATABASE_URL);
  say(T.database(`${url.hostname}${url.pathname}`));

  // Perguntado, e não passado na linha de comando: assim o e-mail não fica no histórico do terminal.
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const email = await prompt.question(T.askEmail).finally(() => prompt.close());

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.data.MIGRATION_DATABASE_URL }),
  });
  try {
    if (action === "retirar") {
      await revokeAdmin(prisma, cipher, email);
      say(T.revoked);
      return;
    }
    const granting = action === "conceder";
    const code = await (granting ? grantAdmin : resetSecondFactor)(prisma, cipher, email);
    say(granting ? T.granted : T.reset);
    say(T.setupCode(code, SETUP_CODE_TTL_HOURS));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Erro desconhecido"}\n`);
  process.exitCode = 1;
});
