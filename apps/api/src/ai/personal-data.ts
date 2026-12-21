// O que sai da API para a IA não leva dado pessoal (RNF-SEG-26, M5-02): nome, e-mail, telefone, CPF e
// número de conta viram marcadores antes do envio. Vale para a mensagem da pessoa, para as respostas
// anteriores da IA e para o resultado das funções (M5-03). A lista do que pode ir fecha na D-18.

export const PERSONAL_MARKERS = {
  name: "[nome]",
  email: "[e-mail]",
  phone: "[telefone]",
  document: "[documento]",
  account: "[número de conta]",
} as const;

const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+/g;
// CPF (000.000.000-00) e CNPJ (00.000.000/0000-00), com ou sem pontuação.
const CNPJ = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
// Cartão: 13 a 19 números, juntos ou em grupos com espaço ou traço.
const CARD = /\b\d(?:[ -]?\d){12,18}\b/g;
// Telefone com DDD: (11) 91234-5678, 11912345678, +55 11 1234-5678.
const PHONE = /(?:\+?55[\s-]?)?(?:\(\d{2}\)|\b\d{2})[\s-]?(?:9[\s-]?)?\d{4}[\s-]?\d{4}\b/g;
// Agência e conta pela palavra antes do número: "agência 1234", "conta 12345-6", "c/c 9876-X".
const ACCOUNT =
  /\b(ag[eê]ncia|ag\.|conta(?:\s+corrente|\s+poupan[cç]a)?|c\/c|c\.c\.)(\s*(?:n[ºo°.]?\s*)?:?\s*)(\d{3,12}(?:-[\dxX])?)\b/gi;
// O que sobrou: sequência longa de números (9 ou mais) sem pontuação de valor em reais.
const LONG_NUMBER = /\b\d{9,}\b/g;

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Partes do nome com 3 letras ou mais: "Ana Paula de Souza" protege "Ana", "Paula" e "Souza". */
function nameParts(names: readonly string[]): string[] {
  const parts = names
    .flatMap((name) => name.split(/\s+/))
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);
  return [...new Set(parts)].sort((a, b) => b.length - a.length);
}

// Ids (UUID) não são dado pessoal e precisam chegar inteiros às funções (M5-03). Saem do texto antes das
// regras e voltam no fim: senão um UUID com muitos números seguidos viraria "número de conta".
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const UUID_SLOT = /\uE000(\d+)\uE001/g;

/** Troca os dados pessoais de um texto pelos marcadores. `names`: nomes conhecidos da pessoa. */
export function redactText(text: string, names: readonly string[] = []): string {
  const ids: string[] = [];
  let out = text
    .replace(UUID_SLOT, "")
    .replace(UUID, (id) => `\uE000${ids.push(id) - 1}\uE001`)
    .replace(EMAIL, PERSONAL_MARKERS.email)
    .replace(CNPJ, PERSONAL_MARKERS.document)
    .replace(CPF, PERSONAL_MARKERS.document)
    .replace(CARD, PERSONAL_MARKERS.account)
    .replace(PHONE, PERSONAL_MARKERS.phone)
    .replace(
      ACCOUNT,
      (_all, word: string, gap: string) => `${word}${gap}${PERSONAL_MARKERS.account}`,
    )
    .replace(LONG_NUMBER, PERSONAL_MARKERS.account);
  for (const part of nameParts(names)) {
    // Palavra inteira, sem diferença de maiúscula. `\p{L}` para "Inês" não casar dentro de "Inêsa".
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(part)}(?![\\p{L}\\p{N}])`, "giu");
    out = out.replace(pattern, PERSONAL_MARKERS.name);
  }
  return out.replace(UUID_SLOT, (_slot, index: string) => ids[Number(index)] ?? "");
}

/** Chave de id (`id`, `entryId`, `accountIds`): o valor vai como está. */
const ID_KEY = /^(?:id|ids|\w+Ids?)$/;

/**
 * Mesma troca em qualquer valor: textos dentro de objetos e listas. Chaves (do código), números, datas e
 * valores de chaves de id passam.
 */
export function redactValue(value: unknown, names: readonly string[] = []): unknown {
  if (typeof value === "string") return redactText(value, names);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, names));
  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        ID_KEY.test(key) ? inner : redactValue(inner, names),
      ]),
    );
  }
  return value;
}
