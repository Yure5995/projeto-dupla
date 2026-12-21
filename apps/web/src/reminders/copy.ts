// Textos da tela de lembretes (M6-05, M6-06, RF-LEM-03), para a pessoa ler.
export const reminderCopy = {
  title: "Lembretes",
  open: "Escolher lembretes",
  intro:
    "Escolha quais lembretes quer receber, por onde e a partir de que horas. Lembrete desligado só volta a funcionar se você ligar de novo.",
  mockNotice: "Prévia com dados de exemplo: o que você mudar aqui some ao recarregar a página.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  reload: "Recarregar os lembretes",
  kinds: {
    bill: {
      title: "Conta a vencer",
      description: "Um e-mail quando uma conta a pagar vence hoje ou amanhã.",
    },
    goal_contribution: {
      title: "Aporte da meta",
      description: "Um aviso quando o aporte da sua meta deste mês ainda não foi feito.",
    },
  },
  enabled: "Receber este lembrete",
  channel: "Por onde",
  channels: { email: "E-mail" },
  channelHint: "Por enquanto, só por e-mail.",
  hour: "A partir de",
  hourLabel: (hour: number) => `${String(hour).padStart(2, "0")}:00`,
  hourHint: "Horário de Brasília. O aviso chega até uma hora depois do horário escolhido.",
  failure: (when: string) =>
    `O último aviso, de ${when}, não foi enviado. Tentamos de novo a cada hora enquanto o lembrete estiver ligado.`,
  save: "Salvar",
  saving: "Salvando…",
  saved: (title: string) => `Lembrete "${title}" salvo.`,
  back: "Voltar para Mais",
  conflict: "Seus lembretes mudaram em outro aparelho. Recarregue e tente de novo.",
} as const;
