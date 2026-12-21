// Textos da tela do Índice Rumo (M6-10), para a pessoa ler. O "como melhorar" de cada fator vem pronto
// da API (textos do motor, `packages/motor/src/rumo-index-copy.ts`) e aparece como chega.
import type { RumoIndexFactorKey } from "@rumo/motor";

export const indexCopy = {
  title: "Índice Rumo",
  intro:
    "Uma nota de 0 a 100 sobre como você está cuidando do seu dinheiro nas últimas 4 semanas. Ela muda conforme você lança, paga as contas e segue o plano.",
  privacy: "Só você vê o seu índice. Ele não é nota de crédito e não vai para nenhum parceiro.",
  mockNotice: "Prévia com dados de exemplo.",
  loading: "Carregando…",
  open: "Ver o Índice",
  score: (score: number) => `${score} de 100`,
  outOf: "de 100",
  period: (from: string, to: string) => `De ${from} a ${to}`,
  // Estado "ainda não dá para calcular" (RF-IND-01)
  notYet: "Ainda não dá para calcular",
  reasons: {
    tooNew: "O índice precisa de pelo menos 14 dias de uso. Continue lançando que ele aparece.",
    fewFactors:
      "O índice precisa de dados em pelo menos 3 dos 5 fatores. Veja abaixo o que faz cada um passar a contar.",
  },
  factors: "O que entra na nota",
  noData: "Ainda não conta",
  weight: (points: number) =>
    points === 1 ? "Vale 1 ponto da nota" : `Vale ${points} pontos da nota`,
  weightPending: (weight: number) => `Vai valer até ${weight} pontos da nota`,
  valueLabel: (name: string) => `${name}: quanto deste fator você já cumpriu`,
  improve: "Como melhorar",
  howToCount: "Como passar a contar",
  allGood: "Está tudo certo neste fator.",
  // Onde resolver cada fator.
  actions: {
    recording: { href: "/lancamentos/novo", label: "Lançar um gasto" },
    bills: { href: "/calendario", label: "Ver o calendário de contas" },
    budget: { href: "/orcamento", label: "Ver o orçamento" },
    forecast: { href: "/fluxo-de-caixa", label: "Ver o fluxo de caixa" },
    goal: { href: "/planejar", label: "Ir para Planejar" },
  } satisfies Record<RumoIndexFactorKey, { href: string; label: string }>,
  names: {
    recording: "Lançou nas últimas semanas",
    bills: "Contas pagas em dia",
    budget: "Dentro do orçamento",
    forecast: "Saldo previsto sem ficar negativo",
    goal: "Progresso da meta",
  } satisfies Record<RumoIndexFactorKey, string>,
  explain: {
    recording: "Conta as semanas em que você lançou pelo menos um gasto ou entrada.",
    bills: "Conta as contas a pagar que venceram no período e foram pagas até o vencimento.",
    budget: "Conta os limites por categoria deste mês que não passaram de 100%.",
    forecast: "Olha se o saldo previsto para os próximos 30 dias fica negativo em algum dia.",
    goal: "Olha se a sua meta de compra chega no prazo com o ritmo dos seus aportes.",
  } satisfies Record<RumoIndexFactorKey, string>,
  counts: {
    recording: (done: number, total: number) =>
      `${done} de ${total} ${total === 1 ? "semana" : "semanas"} com lançamento`,
    bills: (done: number, total: number) =>
      `${done} de ${total} ${total === 1 ? "conta paga" : "contas pagas"} em dia`,
    budget: (done: number, total: number) =>
      `${done} de ${total} ${total === 1 ? "limite respeitado" : "limites respeitados"}`,
  },
  yesNo: {
    forecast: { yes: "O saldo previsto não fica negativo.", no: "O saldo previsto fica negativo." },
    goal: {
      full: "A meta chega no prazo.",
      half: "A meta está atrasada, mas você segue aportando.",
      zero: "A meta está parada ou ainda não teve aporte.",
    },
  },
} as const;
