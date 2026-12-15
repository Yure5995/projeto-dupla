export const cardCopy = {
  title: "Cartões",
  open: "Ver cartões e faturas",
  notice:
    "Simulação com dados fictícios. Os cartões criados aqui são apagados ao recarregar a página.",
  selected: "Cartão selecionado",
  example: "Cartão do dia a dia",
  add: "Adicionar cartão",
  name: "Nome do cartão",
  limit: "Limite em reais",
  closing: "Dia do fechamento",
  due: "Dia do vencimento",
  available: "Limite disponível",
  invoice: "Fatura atual",
  future: "Próximas faturas",
  noCurrent: "Nenhuma fatura aberta.",
  noFuture: "Nenhuma fatura futura.",
  badLimit: "Informe um limite válido em reais. Exemplo: 1200,50.",
  badName: "Informe um nome para o cartão.",
  duplicate: "Já existe um cartão com esse nome.",
  saved: "Cartão adicionado à simulação.",
  dates: (closing: number, due: number) =>
    `Fechamento no dia ${closing} · Vencimento no dia ${due}`,
};
