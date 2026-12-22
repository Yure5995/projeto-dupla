// Textos da conversa com o assistente (M5-04), para a pessoa ler.

export const CONVERSATION_TEXTS = {
  notFound: "Não encontramos essa conversa.",
  conversationFull: "Esta conversa chegou ao limite de mensagens. Comece uma conversa nova.",
  messageInProgress:
    "O assistente ainda está respondendo à mensagem anterior desta conversa. Espere a resposta e mande de novo.",
  tooManyConversations:
    "Você chegou ao limite de conversas guardadas. Apague as que não usa mais para começar outra.",
  dailyLimit:
    "Você chegou ao limite de mensagens do assistente por hoje. Amanhã dá para continuar.",
  /** Quando a IA não devolve texto, ou fica pedindo ferramentas sem responder. */
  noAnswer: "Não consegui responder a isso agora. Tente perguntar de outro jeito.",
  /** No lugar de uma resposta que indicou investimento ou prometeu rendimento (M7-31). */
  investmentRefusal:
    "Não posso indicar investimento nem prometer rendimento. Sou uma inteligência artificial, não sou consultor autorizado pela CVM e não conheço seus objetivos, seu prazo e quanto risco você aceita. Para escolher onde investir, procure um profissional autorizado. Posso explicar conceitos, como reserva de emergência, risco e liquidez.",
  /** Quando a IA propõe um gasto e não escreve nada junto (M5-07). */
  proposalReady: "Confira o gasto e confirme para salvar.",
} as const;
