// Textos da tela de orçamento (M3-04), para a pessoa ler.
export const budgetCopy = {
  title: "Orçamento",
  open: "Ver o orçamento do mês",
  mockNotice: "Prévia com dados de exemplo: o que você salvar aqui some ao recarregar a página.",
  loading: "Carregando…",
  previousMonth: "Mês anterior",
  nextMonth: "Próximo mês",
  // Quanto pode gastar (RF-ORC-01)
  free: "Quanto ainda pode gastar",
  freeMonth: "No mês",
  perDay: (days: number) =>
    days === 1 ? "Hoje (último dia)" : `Por dia, nos ${days} dias que faltam`,
  income: "Entra no mês",
  committed: "Sai no mês",
  reserve: "Vai guardar",
  negative: "O mês já está no vermelho: sai mais do que entra.",
  // Limites (RF-ORC-03)
  limits: "Limites por categoria",
  noBudget: "Este mês ainda não tem orçamento.",
  noLimits: "Nenhum limite neste mês.",
  spentOf: (spent: string, limit: string) => `${spent} de ${limit}`,
  left: (value: string) => `Faltam ${value}`,
  over: (value: string) => `Passou ${value}`,
  full: "Usou o limite inteiro",
  usedLabel: (name: string) => `${name}: quanto do limite já foi usado`,
  levels: {
    ok: "",
    warning: "Chegou a 80% do limite",
    // Com o limite usado inteiro, o "Usou o limite inteiro" já avisa.
    full: "",
    exceeded: "Passou do limite",
  },
  // Ações (RF-ORC-04, 05)
  edit: "Mudar os limites",
  copy: "Copiar o mês anterior",
  copied: "Orçamento copiado do mês anterior.",
  suggest: "Usar a sugestão",
  suggested: (months: number) =>
    months === 0
      ? "Ainda não há gastos para sugerir. Preencha os limites do seu jeito."
      : `Sugestão pela média de ${months === 1 ? "1 mês" : `${months} meses`}. Confira e salve.`,
  // Formulário
  form: "Limites do mês",
  formHint:
    "Deixe em branco a categoria que não precisa de limite. O limite de uma categoria inclui as subcategorias.",
  reserveField: "Quanto quer guardar no mês (R$)",
  limitField: (name: string) => `Limite de ${name} (R$)`,
  placeholder: "Sem limite",
  save: "Salvar orçamento",
  saving: "Salvando…",
  cancel: "Cancelar",
  saved: "Orçamento salvo.",
  badValue: (name: string) => `O valor de ${name} não está certo. Use reais, por exemplo 450,00.`,
} as const;
