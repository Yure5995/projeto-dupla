// Textos da tela do assistente (M5-06).

export const assistantCopy = {
  title: "Assistente",
  mockNotice:
    "Prévia com respostas de exemplo: a conversa daqui some ao recarregar a página e nenhuma IA é chamada.",
  aiNotice: "Você está falando com uma inteligência artificial, não com uma pessoa.",
  aiLimits:
    "Ela explica os números que o Rumo já calculou, pode errar e não recomenda investimentos. Não escreva senhas, CPF nem número de cartão.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  conversation: "Conversa",
  empty: "Pergunte sobre as suas contas, o seu mês ou o seu plano, ou conte um gasto.",
  examplesLabel: "Exemplos de perguntas",
  examples: [
    "Como foi o meu mês?",
    "Quanto tenho nas minhas contas?",
    "Ainda posso gastar quanto?",
    "Gastei 40 no mercado",
  ],
  you: "Você",
  assistant: "Assistente (IA)",
  waiting: "O assistente está respondendo…",
  message: "Sua mensagem",
  messageHint: "Enter envia. Shift e Enter juntos pulam uma linha.",
  emptyMessage: "Escreva uma mensagem.",
  send: "Enviar",
  sending: "Enviando…",
  messagesLeft: (count: number) =>
    count === 0
      ? "Esta foi a sua última mensagem de hoje. Amanhã dá para continuar."
      : count === 1
        ? "Você ainda pode mandar 1 mensagem hoje."
        : `Você ainda pode mandar ${count} mensagens hoje.`,
  sourcesLabel: "De onde vieram os números:",
  noSources: "Esta resposta não consultou os seus números no Rumo.",
  /** Nome de cada ferramenta da API (M5-03) e a tela em que a pessoa confere o número. */
  sources: {
    retrato_do_mes: { label: "Retrato do mês", href: "/" },
    saldos: { label: "Saldos das contas", href: "/contas" },
    orcamento: { label: "Orçamento", href: "/orcamento" },
    fluxo_de_caixa: { label: "Fluxo de caixa", href: "/fluxo-de-caixa" },
    dividas: { label: "Dívidas", href: "/dividas" },
    plano_escolhido: { label: "Plano escolhido", href: "/planejar" },
  } as Record<string, { label: string; href: string }>,
  downTitle: "Assistente fora do ar",
  downText:
    "Sua mensagem continua no campo e nada se perdeu. O resto do Rumo funciona normalmente.",
  saved: (count: number) => `Conversas guardadas (${count})`,
  savedItem: (date: string, count: number) => `${date} · ${count} mensagens`,
  newConversation: "Nova conversa",
  remove: "Apagar esta conversa",
  removeQuestion: "Apagar esta conversa e todas as mensagens dela? Não dá para desfazer.",
  removeConfirm: "Sim, apagar",
  removing: "Apagando…",
  cancel: "Cancelar",
  removed: "Conversa apagada.",
  unexpected: "Não deu para falar com o servidor. Tente de novo em instantes.",
  mock: {
    down: "O assistente está fora do ar agora. Tente de novo daqui a pouco.",
    balances: "Você tem R$ 2.450,00 somando as suas contas.",
    budget: "Pelo seu orçamento, você ainda pode gastar R$ 640,00 este mês, ou R$ 64,00 por dia.",
    proposal: "Confira o gasto no cartão e confirme para salvar.",
    investment:
      "Não posso recomendar investimentos: sou uma inteligência artificial, não sou consultor autorizado pela CVM e não conheço o seu perfil completo. Procure um profissional autorizado.",
    other:
      "Sou o assistente do Rumo, uma inteligência artificial. Posso explicar as suas contas, o seu mês e o seu plano.",
  },
};
