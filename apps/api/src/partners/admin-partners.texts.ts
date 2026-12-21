// Textos das rotas do painel para encaminhamentos e parceiros (M7-07). A tela é o M7-08.
export const ADMIN_PARTNERS_TEXTS = {
  emptyChange: "Diga o que muda: nome, e-mail de contato ou se o parceiro aparece no comparador.",
  partnerNotFound: "Parceiro não encontrado.",
  keyTaken: "Já existe um parceiro com essa chave. Use outra.",
  repeatedTerms: "O parceiro tem duas taxas para o mesmo bem na mesma data.",
  termsKindMismatch: "Essas taxas são de outro tipo de parceiro (consórcio ou financiamento).",
  pastTerms:
    "Essa taxa já está valendo ou começaria no passado. Para mudar, cadastre uma nova a partir de hoje.",
  fictitiousInProduction: "Parceiro fictício não entra em produção.",
  realEmailInFictitious:
    "Parceiro fictício só aceita e-mail de teste, de domínio reservado (ex.: contato@parceiro.test).",
  leadNotFound: "Pedido não encontrado.",
  leadNotSent: "Esse pedido ainda não chegou ao parceiro. O estado não muda.",
  leadOtherOpen:
    "A pessoa já tem outro pedido aberto com esse parceiro. Este não pode ser reaberto.",
} as const;
