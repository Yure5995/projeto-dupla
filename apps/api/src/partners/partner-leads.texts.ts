// Textos do encaminhamento ao parceiro (M4-12), para a pessoa ler. O texto do aceite tem versão: mudou o
// sentido, muda a versão, e quem estava com a tela antiga aberta precisa ler de novo.

/** Versão do texto do aceite, guardada com cada consentimento (RF-PAR-02). */
export const PARTNER_CONSENT_VERSION = "2026-12-18";

export const PARTNER_LEAD_TEXTS = {
  consent: (partner: string) =>
    `Autorizo o Rumo a enviar por e-mail para ${partner} o meu nome, o meu e-mail e o valor da minha meta, para que entrem em contato comigo. A renda e as dívidas só vão se eu marcar. O meu CPF não vai.`,
  revokeNotice: (partner: string) =>
    `Revogar encerra o pedido e impede novos envios. O e-mail que ${partner} já recebeu não é apagado por nós: para pedir que apaguem os seus dados, fale direto com ${partner}.`,
  noPlan: "Escolha um plano antes de falar com um parceiro.",
  planWithoutPartner: "O plano escolhido é juntar o dinheiro, e esse caminho não tem parceiro.",
  planChanged: "O seu plano mudou. Confira os dados e autorize de novo.",
  consentTextChanged: "O texto da autorização mudou. Leia e autorize de novo.",
  partnerUnavailable: "Esse parceiro não está recebendo pedidos agora.",
  nameRequired: "Preencha o seu nome no perfil para o parceiro saber com quem falar.",
  incomeMissing: "Ainda não há renda registrada para enviar. Desmarque a renda e tente de novo.",
  alreadyOpen:
    "Você já tem um pedido aberto com esse parceiro. Para mudar os dados enviados, revogue e peça de novo.",
  tooMany: "Você já fez vários pedidos a esse parceiro hoje. Tente de novo amanhã.",
  deliveryFailed:
    "Não conseguimos confirmar o envio ao parceiro. Tente de novo em alguns minutos: o pedido não vai em dobro.",
  notFound: "Pedido não encontrado.",
} as const;

// Textos do script da dupla, para ler no terminal.
export const LEAD_STATUS_TEXTS = {
  usage:
    "Uso: pnpm --filter @rumo/api leads:status [<código do pedido> <in_conversation | contracted | gave_up | sent>]",
  noDatabase: "Falta a variável DATABASE_URL.",
  none: "Nenhum pedido aberto.",
  notFound: "Pedido não encontrado.",
  notSent: "Esse pedido ainda não chegou ao parceiro. O estado não muda.",
  otherOpen: "A pessoa já tem outro pedido aberto com esse parceiro. Este não pode ser reaberto.",
  done: (id: string, status: string) => `Pedido ${id}: ${status}.`,
  unchanged: (id: string, status: string) => `Pedido ${id} já estava em ${status}.`,
} as const;
