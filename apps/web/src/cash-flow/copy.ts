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
  day: "Dia",
  inflow: "Entra",
  outflow: "Sai",
  balance: "Saldo no fim do dia",
} as const;
