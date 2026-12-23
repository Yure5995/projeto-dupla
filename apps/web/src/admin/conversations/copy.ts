// Textos da amostra de conversas da IA no painel (M7-09).
export const sampleCopy = {
  title: "Conversas da IA",
  intro:
    "Sorteia até 5 conversas para conferir a qualidade das respostas. Nomes, contatos, valores e números de conta chegam trocados por marcadores, como [nome] e [valor].",
  limits:
    "Um primeiro nome escrito em minúsculas, ou sozinho no começo da frase, ainda pode aparecer. Não copie nem compartilhe o texto.",
  audit: "Cada sorteio fica registrado: quem viu e de quem é cada conversa.",
  draw: "Sortear conversas",
  again: "Sortear outras",
  busy: "Sorteando…",
  empty: "Ainda não há conversas para mostrar.",
  count: (n: number) => (n === 1 ? "1 conversa sorteada" : `${n} conversas sorteadas`),
  conversation: (n: number) => `Conversa ${n}`,
  user: "Pessoa",
  assistant: "Assistente (IA)",
  sources: "Consultou:",
  noSources: "Não consultou os números da pessoa.",
};

/** Nome de cada ferramenta da IA (M5-03 e M5-07). Uma nova aparece com o nome técnico até entrar aqui. */
export const sourceLabels: Record<string, string> = {
  retrato_do_mes: "retrato do mês",
  saldos: "saldos",
  orcamento: "orçamento",
  fluxo_de_caixa: "fluxo de caixa",
  dividas: "dívidas",
  plano_escolhido: "plano escolhido",
  propor_lancamento: "proposta de gasto",
};
