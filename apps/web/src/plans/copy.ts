// Textos do comparador de caminhos (M4-05, RF-CMP-01 a 09), para a pessoa ler.
const months = (count: number) => (count === 1 ? "1 mês" : `${count} meses`);

export const planCopy = {
  heading: "Compare os caminhos",
  intro:
    "Juntar e comprar à vista, consórcio ou financiamento: veja quanto cada caminho custa e se a parcela cabe no que sobra do seu mês.",
  mockNotice:
    "Prévia com dados de exemplo: sobra de R$ 1.400,00 por mês e parceiros fictícios. Some ao recarregar a página.",
  noGoal: "Crie a meta acima para comparar os caminhos.",
  loading: "Calculando…",
  retry: "Tentar de novo",
  // Aviso (RF-CMP-09)
  disclaimerTitle: "Isto é uma simulação",
  disclaimer:
    "Não é uma oferta de crédito. Os valores mudam com as condições do parceiro na hora de fechar, e a aprovação depende da análise dele.",
  // Sobra (RF-CMP-03)
  surplus: "Sobra por mês para a meta",
  surplusHint: (list: string) =>
    `Média de ${list}, mais o que suas contas fixas mudam daqui para a frente.`,
  surplusNoMonths:
    "Você começou a usar o Rumo neste mês, então ainda não há meses para a média. Registre seus lançamentos para a conta ficar certa.",
  surplusNegative:
    "Seu mês está fechando no vermelho, então nenhuma parcela cabe por enquanto. Juntar não guarda nada até sobrar dinheiro.",
  // Ordem (RF-CMP-04)
  order: "Do menor custo total para o maior. A comissão que o Rumo recebe nunca muda essa ordem.",
  computedOn: (date: string, version: string) =>
    `Conta feita em ${date}, com a versão ${version} do motor.`,
  outside: "Fora da conta: reajuste do preço do bem e da carta de crédito, e a inflação.",
  // Caminhos (RF-CMP-01)
  paths: {
    savings: "Juntar e comprar à vista",
    consortium: "Consórcio sem lance",
    consortium_bid: "Consórcio com lance",
    financing_price: "Financiamento (parcela fixa, Price)",
    financing_sac: "Financiamento (parcela que cai, SAC)",
  },
  fictitious: "fictício",
  // Cabe ou não cabe (RF-CMP-03)
  fits: "Cabe no seu mês",
  fitsMargin: (amount: string) => `Ainda sobram ${amount} por mês.`,
  doesNotFit: "Não cabe no seu mês",
  missing: (amount: string) => `Faltam ${amount} por mês para a maior parcela caber.`,
  unreachable: "Não chega lá",
  unreachableHint: "Guardando o que sobra hoje, o valor do bem não é alcançado em 50 anos.",
  // Números de cada caminho (RF-CMP-02)
  payment: "Parcela",
  deposit: "Quanto guardar por mês",
  paymentRange: (first: string, last: string) => `${first} no começo, ${last} no fim`,
  term: "Prazo",
  termValue: (count: number) => months(count),
  asset: "Quando você tem o bem",
  assetNow: "Na hora",
  assetIn: (count: number, month: string) => `Em ${months(count)} (${month})`,
  assetLottery: "Por sorteio, em qualquer mês do prazo",
  assetBid: (count: number) => `No mês ${count}, se o lance for o vencedor`,
  lumpSum: "De uma vez",
  lumpSumHint: "Entrada, tarifas, lance ou o que já está guardado.",
  totalCost: "Custo total",
  extraCost: "A mais que o valor do bem",
  lessCost: "A menos que o valor do bem",
  effectiveRate: "Custo efetivo total (CET)",
  effectiveRateValue: (monthly: string, yearly: string) => `${monthly} ao mês, ${yearly} ao ano`,
  none: "Nenhuma",
  // Comissão (RF-CMP-05)
  commission: (amount: string, rate: string, base: string) =>
    `Se você fechar com este parceiro, o Rumo recebe ${amount} (${rate} ${base}).`,
  commissionConsortium: "da carta",
  commissionFinancing: "do valor financiado",
  noCommission: "Neste caminho o Rumo não recebe nada.",
  // Premissas de cada opção (RF-CMP-06)
  assumptions: "Premissas da conta",
  savingsRate: "Rendimento ao mês, já sem imposto",
  savingsDeposit: "Guardado por mês (a sobra)",
  adminFee: "Taxa de administração (do plano todo)",
  reserveFund: "Fundo de reserva (do plano todo)",
  monthlyRate: "Juros ao mês",
  upfrontFees: "Tarifas na assinatura",
  monthlyFees: "Seguros e tarifas por mês",
  iof: "IOF",
  downPayment: "Entrada",
  termUsed: "Prazo usado",
  termLimited: (count: number) =>
    `O parceiro vai até ${months(count)}, então o prazo ficou nesse limite.`,
  validFrom: "Taxas do parceiro valendo desde",
  savingsNote: "Rendimento é premissa, não promessa.",
  // Mudar as premissas (RF-CMP-07)
  change: "Mudar as premissas",
  changeIntro: "Deixe em branco para usar o padrão. A conta é refeita na hora, sem salvar nada.",
  downPaymentField: "Entrada do financiamento (R$)",
  downPaymentHint: (amount: string) => `Padrão: o que já está guardado para a meta, ${amount}.`,
  termField: "Prazo do consórcio e do financiamento (meses)",
  termHint: "Padrão: o prazo máximo de cada parceiro.",
  savingsRateField: "Rendimento de juntar (% ao mês)",
  savingsRateHint: (rate: string) => `Padrão: ${rate}. Vai de 0 a 3%.`,
  bidLegend: "Lance no consórcio (opcional)",
  bidMonthField: "Mês em que quer ser contemplado",
  bidOwnField: "Lance com dinheiro seu (R$)",
  bidEmbeddedField: "Lance embutido, tirado da carta (R$)",
  bidHint: "Com lance, aparecem os dois consórcios: com e sem lance.",
  recalculate: "Recalcular",
  recalculating: "Recalculando…",
  reset: "Voltar ao padrão",
  recalculated: "Caminhos recalculados.",
  badDownPayment: "A entrada não está certa. Use reais, por exemplo 10.000,00, ou deixe em branco.",
  badTerm: "O prazo precisa ser um número inteiro de meses, de 1 a 600.",
  badSavingsRate: "O rendimento precisa ficar entre 0 e 3% ao mês, por exemplo 0,50.",
  badBidMonth: "O mês do lance precisa ser um número inteiro, a partir de 1.",
  badBidAmount: "O valor do lance não está certo. Use reais, por exemplo 5.000,00.",
  bidIncomplete: "Para simular o lance, diga o mês e algum valor de lance.",
  // Escolher o plano (RF-CMP-08)
  choose: "Escolher este caminho",
  chooseLabel: (path: string, partner: string | null) =>
    partner ? `Escolher este caminho: ${path}, com ${partner}` : `Escolher este caminho: ${path}`,
  choosing: "Salvando…",
  chosen: "Plano escolhido.",
  yourPlan: "Seu plano",
  planHeading: "Seu plano escolhido",
  planSummary: (path: string, date: string) => `${path}, escolhido em ${date}.`,
  planPartner: (name: string) => `Parceiro: ${name}.`,
  planVersion: (version: string) => `Calculado pela versão ${version} do motor.`,
  planOld:
    "As contas abaixo podem ter mudado desde a escolha. Para trocar de caminho, é só escolher outro.",
  // Resto da aba Planejar
  diagnosis: "O diagnóstico mostra como está o seu mês e onde dá para sobrar mais para a meta.",
  // Mesmas frases da API, para o mock (dados de exemplo).
  errors: {
    optionUnavailable:
      "Esse caminho não aparece mais com essas premissas. Compare de novo e escolha outra vez.",
  },
} as const;
