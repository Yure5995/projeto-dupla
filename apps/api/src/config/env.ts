import { z } from "zod";

// Variáveis obrigatórias da API, conferidas na subida (RNF-SEG-48).
// Se faltar alguma, a API nem sobe — melhor que quebrar no meio de uma requisição.
const schema = z
  .object({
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
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    // Usuário do banco com o mínimo de permissão (RNF-SEG-15). Migrações usam MIGRATION_DATABASE_URL.
    DATABASE_URL: z.string().startsWith("postgres"),
    // Chaves da criptografia de campos (RNF-SEG-02), no formato "versão:base64", separadas por vírgula.
    DATA_ENCRYPTION_KEYS: z.string().min(1),
    DATA_ENCRYPTION_CURRENT_KEY: z.coerce.number().int().min(1).max(255),
    // Chave do índice cego, para achar e-mail cifrado sem decifrar (base64, 32 bytes).
    BLIND_INDEX_KEY: z.string().min(1),
    // Quantos proxies há na frente da API (Render = 1), para o IP certo nos limites. 0 em desenvolvimento.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    // Envio dos e-mails (D-14). "resend" em produção; "console" (código no terminal) e "memory" (testes)
    // são só para desenvolvimento.
    MAIL_TRANSPORT: z.enum(["console", "memory", "resend"]).default("console"),
    // Chave da API do Resend e remetente (ex.: "Rumo <codigo@seudominio.com>"). Obrigatórios com "resend".
    // Vazio (como no .env.example) conta como não preenchido.
    RESEND_API_KEY: z
      .string()
      .optional()
      .transform((v) => v || undefined),
    EMAIL_FROM: z
      .string()
      .optional()
      .transform((v) => v || undefined),
    // Limites de envio de código em 24 h (RNF-SEG-17). O total é o teto de gasto.
    AUTH_CODES_PER_EMAIL_PER_DAY: z.coerce.number().int().positive().default(10),
    AUTH_CODES_PER_IP_PER_DAY: z.coerce.number().int().positive().default(30),
    AUTH_CODES_PER_DAY_TOTAL: z.coerce.number().int().positive().default(2000),
    // Chave que assina o token de acesso (base64, 32 bytes ou mais). Trocar a chave desconecta todo mundo em até 15 min.
    SESSION_TOKEN_KEY: z.string().min(1),
    // Prefixo do caminho do cookie de renovação. A web sempre repassa /api/* para a API (D-13): use "/api".
    AUTH_COOKIE_PATH_PREFIX: z
      .string()
      .regex(/^(\/[a-z0-9-]+)*$/)
      .default(""),

    // Agendador de tarefas (RNF-DAD-13). Sem valor, liga fora dos testes. "false" desliga.
    SCHEDULER_ENABLED: z.enum(["true", "false"]).optional(),

    // Apagar conta parada há 24 meses (M7-10). Desligado até o ok do advogado: só "true" liga.
    INACTIVE_ACCOUNT_DELETION_ENABLED: z.enum(["true", "false"]).default("false"),

    // Monitoramento de erros (RNF-OPE-03), opcional: endereço que recebe um POST a cada erro 500.
    // Sem valor, os erros ficam só no log. Ver docs/DEPLOY.md.
    ERROR_REPORT_URL: z.url().optional(),

    // Assistente (M5-02). "off" não manda nada para a IA; "fake" é só para testes e CI. O provedor de
    // verdade, com a chave dele, entra depois da D-18.
    AI_PROVIDER: z.enum(["off", "fake"]).default("off"),
    // Teto de gasto com a IA por dia (São Paulo), em centavos. Passou, o assistente fica fora do ar até o
    // dia seguinte.
    AI_DAILY_BUDGET_CENTS: z.coerce.number().int().min(0).max(100_000_000).default(500),
    // Teto de cada pessoa por dia (M7-14, RNF-OPE-04), em centavos. Passou, o assistente fica fora do ar só
    // para ela até o dia seguinte.
    AI_USER_DAILY_BUDGET_CENTS: z.coerce.number().int().min(0).max(100_000_000).default(50),
    // Tempo máximo de uma resposta da IA, em milissegundos.
    AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
    // Mensagens que cada pessoa pode mandar ao assistente por dia, em São Paulo (RNF-SEG-42, D-18).
    AI_MESSAGES_PER_USER_PER_DAY: z.coerce.number().int().min(1).max(1_000).default(30),
  })
  .refine(
    (env) => env.NODE_ENV !== "production" || !["console", "memory"].includes(env.MAIL_TRANSPORT),
    {
      message: "Em produção o código precisa ir por um serviço de e-mail de verdade (D-14).",
      path: ["MAIL_TRANSPORT"],
    },
  )
  .refine((env) => env.NODE_ENV !== "production" || env.AI_PROVIDER !== "fake", {
    message: "Em produção o assistente não pode usar o provedor falso.",
    path: ["AI_PROVIDER"],
  })
  .refine((env) => env.MAIL_TRANSPORT !== "resend" || (env.RESEND_API_KEY && env.EMAIL_FROM), {
    message: "Com MAIL_TRANSPORT=resend, preencha RESEND_API_KEY e EMAIL_FROM (D-14).",
    path: ["RESEND_API_KEY"],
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
