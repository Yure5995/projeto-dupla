import { PrismaPg } from "@prisma/adapter-pg";
import { z } from "zod";

import { FieldCipher } from "../common/crypto/field-cipher";
import { isFullyRotated, rotateEncryptedFields } from "../common/crypto/key-rotation";
import { PrismaClient } from "../generated/prisma/client";

// Confere e troca a chave dos campos cifrados (RNF-SEG-02). Passo a passo: docs/CHAVES-E-BACKUP.md.
//   node --env-file=<arquivo> dist/scripts/rotate-keys.js            só confere, não grava
//   node --env-file=<arquivo> dist/scripts/rotate-keys.js --gravar   cifra de novo com a chave atual
// Não lê o .env sozinho, para ninguém rodar no banco errado sem perceber.

// Só o que o script usa: não precisa das outras variáveis da API.
const Config = z.object({
  DATABASE_URL: z.string().startsWith("postgres"),
  DATA_ENCRYPTION_KEYS: z.string().min(1),
  DATA_ENCRYPTION_CURRENT_KEY: z.coerce.number().int().min(1).max(255),
  BLIND_INDEX_KEY: z.string().min(1),
});

const say = (line: string) => process.stdout.write(`${line}\n`);

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== "--gravar");
  if (unknown.length > 0) throw new Error(`Opção desconhecida: ${unknown.join(" ")}`);
  const write = args.includes("--gravar");

  const config = Config.safeParse(process.env);
  if (!config.success) {
    const names = config.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Falta ou está errado: ${names}`);
  }
  const cipher = FieldCipher.fromEnv(config.data);
  const url = new URL(config.data.DATABASE_URL);
  say(`Banco: ${url.hostname}${url.pathname} · chave atual: ${cipher.currentVersion}`);
  say(write ? "Gravando com a chave atual." : "Só conferindo. Para gravar, use --gravar.");

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.data.DATABASE_URL }),
  });
  try {
    const reports = await rotateEncryptedFields(prisma, cipher, { write });
    for (const r of reports) {
      say(
        `${r.field}: ${r.opened} abriram, ${r.rotated} trocados, ${r.pending} em chave antiga, ${r.failedIds.length} não abriram`,
      );
      if (r.failedIds.length > 0) say(`  não abriram (id): ${r.failedIds.slice(0, 20).join(", ")}`);
    }
    if (isFullyRotated(reports)) {
      say("Tudo abre e tudo está na chave atual.");
      return;
    }
    const failed = reports.some((r) => r.failedIds.length > 0);
    say("NÃO tire a chave antiga: ainda há valores nela ou que não abriram.");
    // Só conferindo, ter valor em chave antiga é normal; não abrir é sempre erro.
    if (failed || write) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Erro desconhecido"}\n`);
  process.exitCode = 1;
});
