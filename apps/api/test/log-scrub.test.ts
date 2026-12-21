import { describe, expect, it } from "vitest";

import { PERSONAL_MARKERS as M } from "../src/ai/personal-data";
import { REDACTED_PATHS } from "../src/common/logging";
import { SCRUBBED, scrubForLog } from "../src/common/log-scrub";

// Filtro dos logs e do monitoramento (RNF-SEG-39, M7-14): o texto livre de um erro sai sem dado pessoal
// nem segredo, e a pilha continua legível.

describe("filtro do texto que vai para o log", () => {
  it("tira e-mail, telefone, CPF e conta da mensagem do erro", () => {
    expect(
      scrubForLog("Error: falhou para ana@exemplo.com, fone (11) 91234-5678, CPF 529.982.247-25"),
    ).toBe(`Error: falhou para ${M.email}, fone ${M.phone}, CPF ${M.document}`);
  });

  it("tira token, cabeçalho de autorização e código", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2lnbmF0dXJhLWZhbHNh";
    expect(scrubForLog(`token inválido ${jwt}`)).toBe(`token inválido ${SCRUBBED}`);
    expect(scrubForLog("Authorization: Bearer abc.def-123")).toBe(
      `Authorization: Bearer ${SCRUBBED}`,
    );
    expect(scrubForLog("GET /x?token=abc123&mes=2026-12 code: 654321")).toBe(
      `GET /x?token=${SCRUBBED}&mes=2026-12 code: ${SCRUBBED}`,
    );
  });

  it("deixa a pilha legível: arquivo, linha e coluna passam", () => {
    const stack =
      "TypeError: Cannot read properties of undefined\n" +
      "    at EntriesService.list (/app/dist/entries/entries.service.js:123:45)\n" +
      "    at async /app/node_modules/@nestjs/core/router/router-execution-context.js:46:28\n" +
      "    at /app/node_modules/.pnpm/@nestjs+core@11.2.13_@nestjs+common@11.2.13/node_modules/@nestjs/core/x.js:1:1\n" +
      "    at C:\\rumo\\node_modules\\.pnpm\\@prisma+client@7.10.1\\node_modules\\@prisma\\client\\index.js:9:9";
    expect(scrubForLog(stack)).toBe(stack);
  });

  it("o pino continua tirando corpo, cookie, token, e-mail e telefone dos campos", () => {
    for (const path of [
      "req.body",
      "req.headers.cookie",
      "req.headers.authorization",
      "*.token",
      "*.email",
      "*.phone",
    ]) {
      expect(REDACTED_PATHS).toContain(path);
    }
  });
});
