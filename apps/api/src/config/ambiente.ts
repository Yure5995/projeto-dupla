import { z } from "zod";

// Variáveis obrigatórias da API, conferidas na subida (RNF-SEG-48).
// Se faltar alguma, a API nem sobe — melhor que quebrar no meio de uma requisição.
const esquema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORTA: z.coerce.number().int().positive().default(3333),
  CORS_ORIGENS: z
    .string()
    .default("http://localhost:3000")
    .transform((v) =>
      v
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  NIVEL_LOG: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type Ambiente = z.infer<typeof esquema>;

export function lerAmbiente(fonte: NodeJS.ProcessEnv = process.env): Ambiente {
  const resultado = esquema.safeParse(fonte);
  if (!resultado.success) {
    const campos = resultado.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Configuração inválida da API. Confira: ${campos}`);
  }
  return resultado.data;
}
