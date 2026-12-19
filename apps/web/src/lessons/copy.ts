// Texto das 5 lições (M6-02, RF-EDU-01, RNF-ACE-07). Este texto também é a transcrição do áudio.
//
// RASCUNHO: espera a aprovação do Yure e do Oman antes de gravar o áudio (issue #197).
//
// Os números dos exemplos saem do motor (M1-07 a M1-10), não de conta à mão. O teste
// `packages/motor/test/lesson-examples.test.ts` roda o motor com as mesmas premissas e falha se
// algum valor daqui deixar de bater. Mudou um número? Mude aqui, no teste e grave o áudio de novo.

/** Mesmas chaves e mesma ordem da API (M6-04, `GET /v1/lessons`). */
export const lessonKeys = ["interest", "consortium", "bid", "financing", "down_payment"] as const;

export type LessonKey = (typeof lessonKeys)[number];

export interface LessonText {
  key: LessonKey;
  title: string;
  /** Uma linha para a lista de lições. */
  summary: string;
  /** O texto da lição, um parágrafo por item, na ordem em que é lido no áudio. */
  paragraphs: string[];
}

export const lessonCopy = {
  title: "Lições",
  examplesNote:
    "Os valores são exemplos para aprender. As taxas mudam de um lugar para outro: no Planejar você usa as suas.",
  lessons: [
    {
      key: "interest",
      title: "Juros: o preço do tempo",
      summary: "Por que a dívida cresce e o dinheiro guardado rende.",
      paragraphs: [
        "Juros são o valor que se paga para usar o dinheiro de outra pessoa por um tempo. Quando você deve, os juros trabalham contra você. Quando você guarda, eles trabalham a seu favor.",
        "Veja uma dívida de R$ 10.000,00 a 2% ao mês, paga em 12 parcelas. Só no primeiro mês, os juros são R$ 200,00. Cada parcela fica em R$ 945,60, e a última, R$ 945,55, acerta os centavos. No fim, você paga R$ 11.347,15: são R$ 1.347,15 só de juros.",
        "Agora o contrário. Guardando R$ 500,00 por mês num lugar que rende 0,8% ao mês, já sem imposto, você junta R$ 10.000,00 em 19 meses, um mês antes do que levaria sem rendimento. Nesse tempo, o rendimento soma R$ 716,02.",
        "Uma taxa ao mês parece pequena, mas pesa no total. Por isso, compare sempre quanto você paga no fim, e não só o valor da parcela.",
      ],
    },
    {
      key: "consortium",
      title: "Consórcio: comprar em grupo",
      summary: "Sem juros, mas com taxas e sem data certa para receber.",
      paragraphs: [
        "No consórcio, um grupo de pessoas paga parcelas todo mês para formar um caixa. Todo mês, uma ou mais pessoas são contempladas e recebem uma carta de crédito para comprar o bem. Não tem juros, mas tem taxa de administração e fundo de reserva.",
        "Veja uma carta de R$ 40.000,00 em 60 meses, com 15% de taxa de administração e 2% de fundo de reserva. O plano inteiro custa R$ 46.800,00, e a parcela fica em R$ 780,00. No fim, você paga R$ 6.800,00 a mais que o valor da carta.",
        "O ponto de atenção é o tempo. Sem lance, você só recebe a carta quando é sorteado, e isso pode acontecer no primeiro mês ou só no último. Se você precisa do bem logo, o consórcio sozinho pode não servir.",
        "Na vida real, a carta e a parcela costumam ser reajustadas uma vez por ano. Este exemplo não conta esse reajuste.",
      ],
    },
    {
      key: "bid",
      title: "Lance: adiantar a sua vez",
      summary: "Receber a carta antes, sem pagar menos no total.",
      paragraphs: [
        "No consórcio, o lance é uma oferta para ser contemplado antes do sorteio. Quem oferece o maior lance do mês costuma levar a carta. O lance não é desconto: é um adiantamento do que você ainda ia pagar.",
        "Volte à carta de R$ 40.000,00, com parcela de R$ 780,00. Você paga 12 parcelas e dá um lance de R$ 9.360,00 do seu bolso. Assim, recebe a carta no mês 12.",
        "Depois do lance, você escolhe uma de duas coisas. Na parcela menor, as 48 parcelas que faltam caem para R$ 585,00. No prazo menor, você continua pagando R$ 780,00, mas termina em 48 meses, e não em 60.",
        "Nos dois casos, o total que sai do seu bolso continua R$ 46.800,00. O lance muda quando você recebe, não quanto você paga.",
        "Também existe o lance embutido, que sai da própria carta. Com um lance embutido de R$ 9.360,00, a carta cai para R$ 30.640,00. Você paga R$ 37.440,00 no total e continua pagando R$ 6.800,00 a mais que o valor que recebe.",
      ],
    },
    {
      key: "financing",
      title: "Financiamento: Price e SAC",
      summary: "Parcela fixa ou parcela que cai, e quanto cada uma custa.",
      paragraphs: [
        "No financiamento, o banco paga o bem agora e você devolve aos poucos, com juros. Todo mês, os juros são calculados sobre o que você ainda deve. Por isso, quanto mais tempo você deve, mais juros paga.",
        "Veja um financiamento de R$ 32.000,00 a 1,5% ao mês em 48 meses. No primeiro mês, os juros são R$ 480,00 nos dois sistemas.",
        "Na tabela Price, a parcela é a mesma do começo ao fim: R$ 940,00, e a última, R$ 939,99, acerta os centavos. No total, você paga R$ 45.119,99, sendo R$ 13.119,99 de juros.",
        "No SAC, você abate a mesma parte da dívida todo mês, então a parcela começa maior e vai caindo. A primeira é R$ 1.146,98, e a última, R$ 676,66. No total, você paga R$ 43.760,00, sendo R$ 11.760,00 de juros.",
        "O SAC sai mais barato no total, mas pesa mais no começo. A Price cabe melhor no mês no início, mas custa mais no fim. Este exemplo não conta seguros, tarifas e impostos, que o banco soma no custo efetivo total.",
      ],
    },
    {
      key: "down_payment",
      title: "Entrada: quanto mais, menos juros",
      summary: "Como a entrada diminui a parcela e os juros.",
      paragraphs: [
        "A entrada é a parte do preço que você paga à vista. O resto é o que você financia. Quanto maior a entrada, menor a dívida, e menos juros você paga.",
        "Veja um carro de R$ 40.000,00 financiado a 1,5% ao mês em 48 meses, pela tabela Price. Com R$ 8.000,00 de entrada, você financia R$ 32.000,00: a parcela fica em R$ 940,00, e os juros somam R$ 13.119,99.",
        "Com R$ 16.000,00 de entrada, você financia R$ 24.000,00: a parcela cai para R$ 705,00, com a última em R$ 704,97, e os juros somam R$ 9.839,97. Os R$ 8.000,00 a mais de entrada economizam R$ 3.280,02 de juros.",
        "Juntar esses R$ 8.000,00 pode levar menos tempo do que parece. Guardando R$ 700,00 por mês a 0,8% ao mês, você chega lá em 11 meses: põe R$ 7.700,00 do bolso, e o rendimento completa com R$ 315,49.",
        "Antes de aumentar a entrada, guarde uma reserva para emergências. Usar todo o dinheiro guardado pode sair caro se aparecer um imprevisto.",
      ],
    },
  ] satisfies LessonText[],
};
