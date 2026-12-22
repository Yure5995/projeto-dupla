export const copy = {
  brand: "Rumo",
  title: "Rumo Adulto",
  description: "Controle financeiro e planejamento de compras.",
  preview: "Dados fictícios",
  navigation: "Seções do Rumo",
  navigationItems: [
    { href: "/", label: "Início" },
    { href: "/controle", label: "Controle" },
    { href: "/planejar", label: "Planejar" },
    { href: "/assistente", label: "Assistente" },
    { href: "/mais", label: "Mais" },
  ],
  home: {
    title: "Meu mês",
    balance: "Saldo disponível",
    accounts: "Contas de dinheiro ativas",
    bill: "Fatura em aberto",
    due: (name: string, date: string) => name + " · vence em " + date,
    noBill: "Nenhuma fatura em aberto.",
    viewCards: "Ver cartões",
    preview: "Prévia com dados de exemplo.",
    loading: "Carregando…",
    owed: "Quanto deve",
    owedUnknown: "Não informado",
    debtsWithoutBalance: (count: number) =>
      count === 1
        ? "1 dívida está sem o valor que falta, e por isso não entrou em Quanto deve."
        : `${count} dívidas estão sem o valor que falta, e por isso não entraram em Quanto deve.`,
    summary: "Retrato do mês",
    income: "Entrou",
    expense: "Saiu",
    remaining: "Sobrou",
    free: "Ainda pode gastar",
    perDay: (value: string, days: number) =>
      value + " por dia nos " + days + (days === 1 ? " dia que falta" : " dias que faltam"),
    viewBudget: "Ver orçamento",
    upcoming: "Próximas contas",
    noUpcoming: "Nada vence nos próximos 7 dias.",
    overdue: "Atrasada",
    dueOn: (date: string) => "vence em " + date,
    toPay: "A pagar",
    toReceive: "A receber",
    noDescription: "Sem descrição",
    viewEntries: "Ver lançamentos",
    alerts: "Alertas",
    noAlerts: "Tudo em ordem por aqui.",
  },
  control: {
    title: "Controle",
  },
  sections: {
    planejar: {
      title: "Planejar",
      heading: "Uma compra que cabe no seu mês",
      description:
        "Compare caminhos para uma compra e acompanhe suas metas quando esta área estiver disponível.",
    },
    assistente: {
      title: "Assistente",
      heading: "Entenda seus números",
      description: "O assistente ainda não está disponível.",
    },
    mais: {
      title: "Mais",
      heading: "Conta e preferências",
      description: "Você pode navegar pela prévia sem entrar em uma conta.",
      signedOut: "Entre para acessar sua conta.",
      checkingAccount: "Verificando sua sessão…",
      retry: "Tentar novamente",
      privacy: "Privacidade e termos",
    },
  },
};
