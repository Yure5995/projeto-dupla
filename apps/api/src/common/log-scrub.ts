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

// Caminho de pacote na pilha parece e-mail para o filtro: `/node_modules/@nestjs/core/x.js` e, no pnpm,
// `/node_modules/.pnpm/@nestjs+core@11.2.13/node_modules/...`. Todo `@` dentro de um trecho que vem logo
// depois de `node_modules/` é guardado antes e devolvido depois.
const PACKAGE_PATH = /node_modules[\\/][^\s():]+/g;
const AT_KEEP = "\ue002";

/** Texto livre pronto para o log: sem e-mail, telefone, CPF, número de conta, token nem código. */
export function scrubForLog(text: string): string {
  return redactText(
    text
      .replace(PACKAGE_PATH, (path) => path.replaceAll("@", AT_KEEP))
      .replace(JWT, SCRUBBED)
      .replace(BEARER, (_all, kind: string) => `${kind} ${SCRUBBED}`)
      .replace(SECRET_FIELD, (_all, key: string, gap: string) => `${key}${gap}${SCRUBBED}`),
  ).replaceAll(AT_KEEP, "@");
}
