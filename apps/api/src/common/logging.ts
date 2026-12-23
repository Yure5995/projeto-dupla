import type { Params } from "nestjs-pino";

import type { Env } from "../config/env";

// Logs sem dados pessoais (RNF-SEG-04 e RNF-SEG-39): nada de corpo, cookie, token, e-mail, telefone ou CPF.
export const REDACTED_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  "req.body",
  "req.query",
  "*.email",
  "*.phone",
  "*.cpf",
  "*.password",
  "*.code",
  "*.token",
  "*.secret",
  "*.otpauthUrl",
  "*.setupCode",
];

export function buildLoggerParams(env: Env): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      redact: { paths: REDACTED_PATHS, censor: "[removido]" },
      // A URL sem query string: links assinados e filtros não vão para o log.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url.split("?")[0],
        }),
      },
      ...(env.NODE_ENV === "development"
        ? { transport: { target: "pino-pretty", options: { singleLine: true } } }
        : {}),
    },
  };
}
