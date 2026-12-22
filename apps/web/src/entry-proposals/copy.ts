// Textos do cartão de confirmação do gasto na conversa (M5-08).

export const entryProposalCopy = {
  title: "Conferir o gasto",
  hint: "Nada foi salvo ainda. Confira, mude o que precisar e confirme.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  amount: "Valor (R$)",
  date: "Data",
  account: "Conta",
  chooseAccount: "Escolha a conta",
  category: "Categoria",
  confirm: "Confirmar gasto",
  confirming: "Salvando…",
  discard: "Descartar",
  saved: (value: string, date: string) => `Gasto de ${value} em ${date} salvo.`,
  viewEntries: "Ver lançamentos",
  discarded: "Gasto descartado. Nada foi salvo.",
  noAccounts: "Cadastre uma conta para registrar o gasto.",
  createAccount: "Ir para as contas",
  alreadySaved:
    "Este gasto já tinha sido salvo. Confira em Lançamentos antes de registrar de novo.",
  /** Na conversa reaberta: a proposta não fica guardada (M5-07). */
  closed:
    "O cartão deste gasto não está mais aberto. Se você não confirmou, conte o gasto de novo.",
};
