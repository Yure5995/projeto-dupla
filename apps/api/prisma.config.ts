import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// O Prisma 7 não lê o .env sozinho.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  // Um arquivo por área (RNF-DAD-12): prisma/schema/<area>.prisma
  schema: "prisma/schema",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Migrações rodam com o dono do banco; a API usa DATABASE_URL, com o mínimo de permissão.
    url: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL ?? "",
    ...(process.env.SHADOW_DATABASE_URL
      ? { shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL }
      : {}),
  },
});
