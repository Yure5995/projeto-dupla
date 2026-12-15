import type { Params } from "nestjs-pino";

import type { Ambiente } from "../config/ambiente";

// Logs sem dados pessoais (RNF-SEG-04 e RNF-SEG-39): nada de corpo, cookie, token, e-mail ou telefone.
export const CAMPOS_PROIBIDOS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  "req.body",
  "req.query",
  "*.email",
  "*.telefone",
  "*.senha",
  "*.codigo",
  "*.token",
];

export function configurarLogs(ambiente: Ambiente): Params {
  return {
    pinoHttp: {
      level: ambiente.NIVEL_LOG,
      redact: { paths: CAMPOS_PROIBIDOS, censor: "[removido]" },
      // A URL sem query string: links assinados e filtros não vão para o log.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url.split("?")[0],
        }),
      },
      ...(ambiente.NODE_ENV === "development"
        ? { transport: { target: "pino-pretty", options: { singleLine: true } } }
        : {}),
    },
  };
}
