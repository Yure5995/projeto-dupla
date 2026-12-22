import { PERSONAL_MARKERS, redactText } from "../personal-data";

// Texto da amostra de conversas no painel (M7-09, RF-ADM-05). Vai além do filtro da IA (M5-02): também tira
// valores e nomes que não estão no cadastro. Na dúvida, esconde: melhor perder uma palavra que mostrar um nome.

export const SAMPLE_MARKERS = {
  ...PERSONAL_MARKERS,
  amount: "[valor]",
  code: "[código]",
  link: "[link]",
} as const;

const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
/** `@usuario` solto. O `@` de um e-mail vem colado a uma letra e fica para o `redactText`. */
const HANDLE = /(?<![\p{L}\p{N}._%+-])@[\p{L}\p{N}_][\p{L}\p{N}_.]*/gu;

const UNIT = "(?:mil|milhão|milhões|k|reais|real|contos?|pilas?|centavos?|%)";
/** Qualquer número, com ou sem "R$" antes e "mil", "reais" ou "%" depois. Leva junto datas e prazos. */
const DIGITS = new RegExp(
  `(?:R\\$\\s*)?\\p{Nd}+(?:[.,/:-]\\p{Nd}+)*(?:\\s*${UNIT}(?!\\p{L}))*`,
  "giu",
);
const NUMBER_WORD =
  "(?:uma?|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|" +
  "dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|" +
  "cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|" +
  "novecent[oa]s|mil|milhão|milhões)(?!\\p{L})";
/** Número por extenso: "quarenta reais", "dois mil e quinhentos". */
const SPELLED = new RegExp(
  `(?<!\\p{L})${NUMBER_WORD}(?:\\s+(?:e\\s+)?${NUMBER_WORD})*(?:\\s+(?:de\\s+)?${UNIT}(?!\\p{L}))?`,
  "giu",
);
/** "um" e "uma" sozinhos quase sempre são artigo: "uma conta". */
const ARTICLE = /^uma?$/i;

const CAPITALIZED = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}'’-]*\p{L}/gu;
/** Palavras com maiúscula que não são nome de ninguém e ajudam a entender a conversa. */
const KNOWN = new Set(
  "rumo pix ia cvm cdb cdi selic ipva iptu iof irpf fgts inss cpf cnpj ted doc clt fii lci lca cet".split(
    " ",
  ),
);
const NEXT_IS_CAPITALIZED = /^\s+\p{Lu}\p{L}/u;

/** A palavra em `offset` começa uma frase? Aí a maiúscula não diz que é nome. */
function startsSentence(text: string, offset: number): boolean {
  let i = offset - 1;
  while (i >= 0 && /[^\S\n]|["'“”‘’(*•–-]/.test(text[i]!)) i--;
  return i < 0 || /[.!?:;…\n]/.test(text[i]!);
}

/**
 * Troca por marcadores o que pode identificar a pessoa. `names`: os nomes do cadastro dela e de quem divide o
 * espaço. Nome fora do cadastro só é reconhecido pela maiúscula no meio da frase, ou seguido de outra maiúscula:
 * um primeiro nome em minúscula, ou sozinho no começo da frase, ainda pode passar.
 */
export function maskConversationText(text: string, names: readonly string[]): string {
  const plain = text
    .replace(LINK, SAMPLE_MARKERS.link)
    .replace(UUID, SAMPLE_MARKERS.code)
    .replace(HANDLE, SAMPLE_MARKERS.name);
  return redactText(plain, names)
    .replace(DIGITS, SAMPLE_MARKERS.amount)
    .replace(SPELLED, (match) => (ARTICLE.test(match) ? match : SAMPLE_MARKERS.amount))
    .replace(CAPITALIZED, (word, offset: number, all: string) => {
      if (KNOWN.has(word.toLowerCase())) return word;
      const alone = !NEXT_IS_CAPITALIZED.test(all.slice(offset + word.length));
      return alone && startsSentence(all, offset) ? word : SAMPLE_MARKERS.name;
    });
}
