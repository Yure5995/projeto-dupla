// Texto das 5 lições (RF-EDU-01, RNF-ACE-07). O texto é também a transcrição do áudio.
// PROVISÓRIO: os textos de verdade vêm do M6-02 (#197), revisados pelos dois, com exemplos que dão os
// mesmos números do motor. Até lá, estes textos só servem para montar a tela e não trazem números.
// As chaves são as da API do M6-04; `slug` é o endereço da lição na web (/licoes/<slug>).

export const LESSON_KEYS = ["interest", "consortium", "bid", "financing", "down_payment"] as const;

export type LessonKey = (typeof LESSON_KEYS)[number];

export interface LessonText {
  slug: string;
  title: string;
  /** Uma frase sobre o que a pessoa aprende, para a lista. */
  summary: string;
  /** O texto da lição, um parágrafo por item. É o mesmo que se ouve no áudio. */
  paragraphs: readonly string[];
  /** Arquivo de áudio em `apps/web/public`, ou `null` enquanto ainda não foi gravado. */
  audio: string | null;
}

export const lessonTexts: Record<LessonKey, LessonText> = {
  interest: {
    slug: "juros",
    title: "Juros",
    summary: "O preço de usar dinheiro que não é seu.",
    paragraphs: [
      "Juros é o valor que você paga por usar um dinheiro emprestado.",
      "Quanto maior o prazo, mais juros você paga no total.",
    ],
    audio: null,
  },
  consortium: {
    slug: "consorcio",
    title: "Consórcio",
    summary: "Um grupo que junta dinheiro para comprar aos poucos.",
    paragraphs: [
      "No consórcio, um grupo de pessoas paga parcelas todo mês.",
      "A cada mês, alguém do grupo recebe a carta para comprar o bem.",
    ],
    audio: null,
  },
  bid: {
    slug: "lance",
    title: "Lance",
    summary: "Um jeito de tentar receber a carta antes no consórcio.",
    paragraphs: [
      "O lance é um valor que você oferece para receber a carta antes.",
      "Quem oferece o maior lance no mês costuma ser escolhido.",
    ],
    audio: null,
  },
  financing: {
    slug: "financiamento",
    title: "Financiamento",
    summary: "Levar o bem agora e pagar com juros depois.",
    paragraphs: [
      "No financiamento, o banco paga o bem e você devolve em parcelas.",
      "As parcelas trazem juros, então o total fica maior que o preço do bem.",
    ],
    audio: null,
  },
  down_payment: {
    slug: "entrada",
    title: "Entrada",
    summary: "A parte que você paga logo no começo.",
    paragraphs: [
      "A entrada é o valor que você paga à vista na hora da compra.",
      "Quanto maior a entrada, menor o valor que fica para pagar depois.",
    ],
    audio: null,
  },
};

export function lessonBySlug(slug: string): LessonKey | undefined {
  return LESSON_KEYS.find((key) => lessonTexts[key].slug === slug);
}
