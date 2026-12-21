// Textos da tela de relatórios (M3-25, RF-REL-01 a 04 e 06), para a pessoa ler.
export const reportsCopy = {
  title: "Relatórios",
  open: "Ver os relatórios do mês",
  mockNotice: "Prévia com dados de exemplo.",
  loading: "Carregando…",
  retry: "Tentar novamente",
  previousMonth: "Mês anterior",
  nextMonth: "Próximo mês",
  // Filtros (RF-REL-06)
  filters: "Filtros",
  account: "Conta",
  card: "Cartão",
  category: "Categoria",
  tag: "Tag",
  allAccounts: "Todas as contas",
  allCards: "Todos os cartões",
  allCategories: "Todas as categorias",
  allTags: "Todas as tags",
  expenseCategories: "Gastos",
  incomeCategories: "Entradas",
  archivedAccount: (name: string) => `${name} (arquivada)`,
  archivedCard: (name: string) => `${name} (arquivado)`,
  clear: "Limpar filtros",
  filtered: (count: number) => (count === 1 ? "1 filtro aplicado." : `${count} filtros aplicados.`),
  accountAndCard: "Com conta e cartão, entra o que mexeu em qualquer um dos dois.",
  // Gastos por categoria (RF-REL-01)
  byCategory: "Gastos por categoria",
  totalSpent: (total: string) => `Total gasto no mês: ${total}`,
  noSpending: "Nenhum gasto neste mês com esses filtros.",
  noCategory: "Sem categoria",
  share: (name: string, amount: string, percent: string) => `${name}: ${amount} (${percent})`,
  // Entradas e saídas em 12 meses (RF-REL-02)
  last12: "Entradas e saídas nos últimos 12 meses",
  income: "Entrou",
  expense: "Saiu",
  surplus: "Sobrou",
  month: "Mês",
  last12Summary: (from: string, to: string, income: string, expense: string) =>
    `Entradas e saídas de ${from} a ${to}. No total, entrou ${income} e saiu ${expense}.`,
  details: "Ver os números mês a mês",
  monthsTable: "Tabela mês a mês",
  // Comparação com a média (RF-REL-03)
  comparison: "Este mês e a média",
  comparisonHint: (months: number) =>
    months === 0
      ? "Ainda não há meses anteriores para comparar."
      : `A média é dos ${months === 1 ? "último mês" : `últimos ${months} meses`} antes deste.`,
  current: "Este mês",
  average: "Média",
  difference: "Diferença",
  newCategory: "nova",
  comparisonTable: "Tabela do mês e a média",
  noComparison: "Nada para comparar neste mês com esses filtros.",
  // Maiores gastos (RF-REL-04)
  biggest: "Maiores gastos do mês",
  noBiggest: "Nenhum gasto neste mês com esses filtros.",
  noDescription: "Gasto sem descrição",
};
