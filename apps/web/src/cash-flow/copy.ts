// Textos da tela do fluxo de caixa (M3-07), para a pessoa ler.
export const cashFlowCopy = {
  title: "Fluxo de caixa",
  open: "Ver o fluxo de caixa",
  mockNotice: "Prévia com dados de exemplo.",
  loading: "Carregando…",
  noAccounts:
    "Cadastre uma conta de banco ou a carteira para ver quanto vai ter nos próximos dias.",
  // Resumo (RF-FLX-01)
  summary: "Os próximos 30 dias",
  now: "Saldo de agora",
  end: (date: string) => `Em ${date}`,
  lowest: (date: string) => `Menor saldo, em ${date}`,
  // Aviso (RF-FLX-02)
  negative: (date: string, days: number) =>
    days === 0
      ? `Seu saldo fica negativo hoje.`
      : `Seu saldo fica negativo em ${date}, ${days === 1 ? "amanhã" : `daqui a ${days} dias`}.`,
  negativeHint: "Veja o que sai antes desse dia e o que dá para adiar.",
  positive: "Seu saldo fica positivo nos próximos 30 dias.",
  // Gráfico
  chart: "Saldo previsto dia a dia",
  chartSummary: (from: string, to: string, low: string, lowDate: string) =>
    `Saldo previsto de ${from} a ${to}. O menor saldo é ${low}, em ${lowDate}.`,
  // Lista de dias com movimento
  details: "Ver os dias com dinheiro entrando ou saindo",
  noMoves: "Nenhuma entrada ou saída prevista nos próximos 30 dias.",
  movesTable: "Movimentos dia a dia",
  day: "Dia",
  inflow: "Entra",
  outflow: "Sai",
  balance: "Saldo no fim do dia",
  // Simular "e se" (M3-08, RF-FLX-05)
  whatIf: {
    title: "E se…?",
    hint: "Teste um gasto extra ou uma entrada a mais e veja o que acontece com o saldo. Nada é salvo.",
    kind: "O que você quer testar",
    kinds: { expense: "Um gasto extra", income: "Uma entrada a mais" },
    value: "Valor (R$)",
    date: "Em que dia",
    simulate: "Simular",
    clear: "Tirar a simulação",
    badValue: "O valor não está certo. Use reais, por exemplo 450,00.",
    badDate: "Escolha um dia dentro dos próximos 30 dias.",
    summary: "Os próximos 30 dias, com a simulação",
    active: (expense: boolean, value: string, date: string) =>
      `Simulando ${expense ? "um gasto extra" : "uma entrada a mais"} de ${value} em ${date}. Nada foi salvo.`,
    lowest: (before: string, after: string) =>
      before === after
        ? `O menor saldo continua em ${after}.`
        : `O menor saldo vai de ${before} para ${after}.`,
    becameNegative: (date: string) => `Com isso, o saldo fica negativo em ${date}.`,
    noLongerNegative: "Com isso, o saldo não fica mais negativo.",
    stillNegative: (before: string, after: string) =>
      before === after
        ? `O saldo continua ficando negativo em ${after}.`
        : `O dia em que o saldo fica negativo muda de ${before} para ${after}.`,
  },
} as const;
