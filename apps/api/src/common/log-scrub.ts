import { redactText } from "../ai/personal-data";

// O que vai para o log e para o monitoramento de erros sai sem dado pessoal nem segredo (RNF-SEG-39, M7-14).
// O pino já tira corpo, cookie, token, e-mail e telefone dos campos da requisição (`logging.ts`); isto
// cobre o texto livre que ele não enxerga: a mensagem e a pilha de um erro, que podem repetir o que a
// pessoa digitou ou um token que veio num cabeçalho.

const JWT = /\beyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]{4,}/g;
const BEARER = /\b(Bearer|Basic)\s+[\w.~+/=-]+/gi;
// `token=...`, `code: "123456"`, `password=...` dentro de uma mensagem ou URL.
const SECRET_FIELD =
  /\b(token|access_token|refresh_token|code|password|secret|api[_-]?key)(["']?\s*[:=]\s*["']?)[^\s"'&,;}]+/gi;

export const SCRUBBED = "[removido]";

// Caminho de pacote com escopo na pilha (`/node_modules/@nestjs/core/x.js`) parece e-mail para o filtro:
// o `/@` é guardado antes e devolvido depois.
const SCOPED_PATH = /\/@/g;
const SCOPED_PATH_KEEP = "/\u0000";

/** Texto livre pronto para o log: sem e-mail, telefone, CPF, número de conta, token nem código. */
export function scrubForLog(text: string): string {
  return redactText(
    text
      .replace(SCOPED_PATH, SCOPED_PATH_KEEP)
      .replace(JWT, SCRUBBED)
      .replace(BEARER, (_all, kind: string) => `${kind} ${SCRUBBED}`)
      .replace(SECRET_FIELD, (_all, key: string, gap: string) => `${key}${gap}${SCRUBBED}`),
  ).replaceAll(SCOPED_PATH_KEEP, "/@");
}
