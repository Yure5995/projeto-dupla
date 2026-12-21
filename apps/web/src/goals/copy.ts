// Textos da tela da meta (M4-10, RF-MET-01 a 04), para a pessoa ler.
const months = (count: number) => (count === 1 ? "1 mês" : `${count} meses`);

export const goalCopy = {
  mockNotice: "Prévia com dados de exemplo: o que você salvar aqui some ao recarregar a página.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  kinds: { car: "Carro", motorcycle: "Moto", real_estate: "Imóvel" },
  // Sem meta (RF-MET-01)
  empty: "Sua meta de compra",
  emptyIntro:
    "Escolha o que quer comprar, quanto custa e até quando quer chegar lá. Depois é só registrar o que for guardando.",
  // Formulário da meta
  kindLegend: "O que você quer comprar?",
  target: "Quanto custa (R$)",
  initial: "Quanto já tem guardado para isso (R$)",
  initialHint: "Opcional. Conta no total, mas não no ritmo dos aportes.",
  desiredMonth: "Até quando quer comprar",
  desiredMonthHint: "Mês e ano. Dá para escolher até 50 anos para a frente.",
  create: "Criar a meta",
  creating: "Criando…",
  created: "Meta criada.",
  editHeading: "Mudar a meta",
  save: "Salvar a meta",
  saving: "Salvando…",
  saved: "Meta salva.",
  cancel: "Cancelar",
  badTarget: "O valor do bem não está certo. Use reais, por exemplo 85.000,00.",
  badInitial:
    "O valor guardado não está certo. Use reais, por exemplo 5.000,00, ou deixe em branco.",
  badMonth: "Escolha o mês e o ano do prazo.",
  // Progresso (RF-MET-02)
  heading: (kind: string) => `Meta: ${kind}`,
  savedOf: (saved: string, target: string) => `${saved} de ${target}`,
  progressLabel: "Quanto da meta você já juntou",
  remaining: "Falta juntar",
  pace: "Ritmo dos aportes",
  paceHint: "Média por mês dos últimos 3 meses.",
  noPace: "Ainda sem aporte",
  predicted: "Previsão de chegar lá",
  noPrediction: "Sem previsão",
  desired: "Prazo que você quer",
  // Aviso de ritmo (RF-MET-04)
  status: {
    reached: "Você chegou lá: já juntou o valor do bem.",
    onTrack: (month: string) => `No ritmo atual, você chega lá em ${month}, dentro do prazo.`,
    late: (month: string, late: number) =>
      `No ritmo atual, você chega lá em ${month}, ${months(late)} depois do prazo.`,
    stopped: "Você não fez aportes nos últimos 3 meses. Sem aporte, a meta não anda.",
    tooSlow: "No ritmo atual, levaria mais de 50 anos para chegar lá.",
    noPace: "Registre o primeiro aporte para ver quando você chega lá.",
  },
  lateTitle: "O ritmo está atrasando a meta",
  // Aportes (RF-MET-03)
  contribute: "Registrar aporte",
  separate:
    "O aporte fica só na meta: não mexe no saldo das suas contas nem nos lançamentos do mês.",
  date: "Data",
  amount: "Valor (R$)",
  contributeButton: "Registrar",
  contributing: "Registrando…",
  contributed: "Aporte registrado.",
  badAmount: "O valor do aporte não está certo. Use reais, por exemplo 500,00.",
  badDate: "Escolha uma data até hoje.",
  history: "Aportes",
  noContributions: "Nenhum aporte ainda.",
  removeContribution: (amount: string, date: string) => `Apagar o aporte de ${amount} em ${date}`,
  remove: "Apagar",
  removed: "Aporte apagado.",
  // Mudar e apagar a meta
  manage: "Mudar ou apagar a meta",
  edit: "Mudar a meta",
  removeGoal: "Apagar a meta",
  confirmRemove: "Isso apaga a meta e todos os aportes dela. Não dá para desfazer.",
  confirmRemoveButton: "Sim, apagar a meta",
  goalRemoved: "Meta apagada.",
  // Resto da aba Planejar
  compareSoon:
    "O comparador de caminhos (juntar, consórcio ou financiamento) chega em breve. Enquanto isso, o diagnóstico mostra como está o seu mês.",
  // Mesmas frases da API, para o mock (dados de exemplo).
  errors: {
    monthInPast: "O prazo não pode ser num mês que já passou.",
    monthTooFar: "Escolha um prazo de até 50 anos.",
    futureDate: "O aporte não pode ter data depois de hoje.",
    notFound: "Você ainda não criou uma meta.",
    contributionNotFound: "Não encontramos esse aporte.",
    alreadyExists: "Você já tem uma meta. Mude a que existe em vez de criar outra.",
    versionConflict: "A meta mudou em outro aparelho. Recarregue e tente de novo.",
  },
} as const;
