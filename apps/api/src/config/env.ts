import { z } from "zod";

// Variáveis obrigatórias da API, conferidas na subida (RNF-SEG-48).
// Se faltar alguma, a API nem sobe — melhor que quebrar no meio de uma requisição.
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3333),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) =>
      v
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  // Usuário do banco com o mínimo de permissão (RNF-SEG-15). Migrações usam MIGRATION_DATABASE_URL.
  DATABASE_URL: z.string().startsWith("postgres"),
  // Chaves da criptografia de campos (RNF-SEG-02), no formato "versão:base64", separadas por vírgula.
  DATA_ENCRYPTION_KEYS: z.string().min(1),
  DATA_ENCRYPTION_CURRENT_KEY: z.coerce.number().int().min(1).max(255),
  // Chave do índice cego, para achar e-mail cifrado sem decifrar (base64, 32 bytes).
  BLIND_INDEX_KEY: z.string().min(1),
});

export type Env = z.infer<typeof schema>;

export function readEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Configuração inválida da API. Confira: ${fields}`);
  }
  return result.data;
}
