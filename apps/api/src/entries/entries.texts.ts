// Textos da área de lançamentos, para a pessoa ler.
export const ENTRY_TEXTS = {
  notFound: "Não encontramos esse lançamento.",
  accountNotFound: "Não encontramos essa conta.",
  accountArchived: "Essa conta está arquivada. Desarquive para lançar nela.",
  cardNeedsInvoice: "Compra no cartão entra pela área do cartão, para cair na fatura certa.",
  cardPurchaseNotEditable:
    "Compra no cartão ainda não se muda por aqui. Apague e lance de novo pela área do cartão.",
  categoryNotFound: "Não encontramos essa categoria.",
  categoryKindMismatch:
    "Escolha uma categoria do mesmo tipo: gasto com categoria de gasto, entrada com de entrada.",
  categoryHidden: "Essa categoria está oculta. Mostre de novo para usar.",
  notEditable: "Esse lançamento não se muda por aqui.",
  versionConflict: "Esse lançamento mudou em outro aparelho. Recarregue e tente de novo.",
  invalidCursor: "Não deu para continuar a lista. Recarregue a página.",
  sameAccount: "Escolha contas diferentes para a origem e o destino.",
  transferNeedsCardArea: "Pagamento de fatura do cartão entra pela área do cartão.",
  adjustmentOnCard:
    "O saldo do cartão vem da fatura. Para corrigir, ajuste a compra ou o pagamento.",
  nothingToAdjust: "O saldo já está igual ao que você informou. Não há o que ajustar.",
  dateInFuture: "Escolha uma data de hoje ou de antes.",
  splitMismatch: "A soma das categorias tem que dar o valor do lançamento.",
  splitNeedsLines:
    "Esse lançamento está dividido em categorias. Para mudar o valor, mande a divisão nova junto.",
  purchaseOnlyExpense: "Loja e itens são só para gasto.",
  tooManyStores: "Você chegou ao limite de lojas. Use uma que já existe.",
  exportTooLarge: "São lançamentos demais para um arquivo só. Escolha um período menor.",
} as const;

/** Cabeçalho e textos do CSV exportado (M3-20). */
export const ENTRY_EXPORT_TEXTS = {
  columns: [
    "Data",
    "Tipo",
    "Valor",
    "Conta",
    "Conta de destino",
    "Categoria",
    "Descrição",
    "Situação",
    "Vencimento",
  ],
  kinds: {
    opening: "Saldo inicial",
    income: "Entrada",
    expense: "Gasto",
    transfer: "Transferência",
    adjustment: "Ajuste",
  },
  paid: "Pago",
  unpaid: "A pagar",
  received: "Recebido",
  toReceive: "A receber",
  fileName: "rumo-lancamentos",
} as const;
