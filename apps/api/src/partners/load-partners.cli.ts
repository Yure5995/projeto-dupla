import "../load-env";

import { readFileSync } from "node:fs";

import { PrismaService } from "../database/prisma.service";
import { loadPartners } from "./load-partners";
import { PARTNER_TEXTS as T } from "./partners.texts";

// Carga dos parceiros pelo terminal (M4-11): `pnpm --filter @rumo/api partners:load <arquivo.json>`.
// O caminho é a partir de `apps/api`. Precisa do build antes.

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error(T.usage);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error(T.noDatabase);
  const input: unknown = JSON.parse(readFileSync(file, "utf8"));
  const prisma = new PrismaService(url);
  try {
    const result = await loadPartners(prisma, input, {
      production: process.env.NODE_ENV === "production",
    });
    process.stdout.write(`${T.done(result)}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
