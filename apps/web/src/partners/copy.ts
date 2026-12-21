// Textos do encaminhamento ao parceiro (M4-13). O texto do aceite e o aviso de revogar vêm da API, com a
// versão (RF-PAR-02); as cópias abaixo são só dos dados de exemplo.
import type { LeadStatus } from "./client";

export const partnerCopy = {
  ask: "Quero falar com um parceiro",
  close: "Fechar",
  loading: "Carregando…",
  retryLoad: "Tentar carregar de novo",
  mockNotice:
    "Dados de exemplo: nada é enviado de verdade. O Financiamento Teste falha na primeira tentativa, para mostrar esse caso.",
  // Antes do aceite (RF-PAR-02)
  reviewHeading: (partner: string) => `Falar com ${partner}`,
  fictitious: "Parceiro fictício, para teste.",
  review: "Veja o que vai por e-mail. Nada sai antes de você autorizar.",
  always: "Vai sempre",
  optional: "Só vai se você marcar",
  name: "Nome",
  contact: "E-mail",
  goalValue: "Valor da meta",
  income: "Renda média por mês",
  noIncome: "Ainda não há renda registrada para enviar.",
  debts: "Total das dívidas",
  noDebts: "Nenhuma dívida registrada",
  debtsValue: (count: number, payment: string, principal: string | null) =>
    `${count === 1 ? "1 dívida" : `${count} dívidas`}, ${payment} por mês, ${principal ? `${principal} no total` : "saldo total não informado"}`,
  nameMissing: "Falta o seu nome, para o parceiro saber com quem falar.",
  fillName: "Preencher o nome no perfil",
  unavailable: "Esse parceiro não está recebendo pedidos agora.",
  acceptFirst: "Marque a autorização para enviar.",
  dataChanged: "Os dados mudaram desde que você abriu. Confira e autorize de novo.",
  send: "Autorizar e enviar",
  sendAgain: "Tentar de novo",
  sending: "Enviando…",
  sent: "Pedido enviado ao parceiro.",
  alreadyAsked: "Você já tem um pedido com esse parceiro.",
  refresh: "Atualizar",
  // Pedido feito (RF-PAR-03)
  status: {
    sending: { label: "Enviando", hint: "O e-mail ainda está saindo. Atualize em instantes." },
    failed: {
      label: "Falhou",
      hint: "Não conseguimos confirmar que o e-mail chegou ao parceiro.",
    },
    sent: { label: "Enviado", hint: "O parceiro recebeu o seu pedido e vai falar com você." },
    in_conversation: { label: "Em conversa", hint: "O parceiro já está falando com você." },
    contracted: { label: "Contratado", hint: "Você fechou com esse parceiro." },
    gave_up: { label: "Desistiu", hint: "Esse pedido foi encerrado sem contrato." },
  } satisfies Record<LeadStatus, { label: string; hint: string }>,
  statusLabel: "Estado do pedido:",
  sentOn: (date: string) => `Enviado em ${date}.`,
  askedOn: (date: string) => `Pedido feito em ${date}.`,
  ended: (date: string) => `Autorização encerrada em ${date}. Nada mais é enviado por este pedido.`,
  sentData: "Dados enviados",
  triedData: "Dados da última tentativa",
  // Revogar (RNF-SEG-33)
  revoke: "Revogar",
  revokeLabel: (partner: string) => `Revogar a autorização de ${partner}`,
  confirmRevoke: "Revogar a autorização",
  revoking: "Revogando…",
  keep: "Manter",
  revoked: "Autorização revogada.",
  // Quem recebeu meus dados
  listTitle: "Quem recebeu meus dados",
  listIntro:
    "Cada pedido seu a um parceiro, com os dados que foram. Revogar impede novos envios, mas não apaga o e-mail que o parceiro já recebeu.",
  listLink: "Ver quem recebeu meus dados",
  listCard: "Veja os pedidos que você fez a parceiros, o que foi enviado, e revogue quando quiser.",
  empty: "Nenhum parceiro recebeu dados seus.",
  retryWhere: "Para tentar de novo, abra Planejar com esse parceiro no plano escolhido.",
  openPlan: "Ir para Planejar",
  // Cópias da API, para o mock (dados de exemplo).
  mock: {
    consent: (partner: string) =>
      `Autorizo o Rumo a enviar por e-mail para ${partner} o meu nome, o meu e-mail e o valor da minha meta, para que entrem em contato comigo. A renda e as dívidas só vão se eu marcar. O meu CPF não vai.`,
    revokeNotice: (partner: string) =>
      `Revogar encerra o pedido e impede novos envios. O e-mail que ${partner} já recebeu não é apagado por nós: para pedir que apaguem os seus dados, fale direto com ${partner}.`,
    noPartner: "O plano escolhido é juntar o dinheiro, e esse caminho não tem parceiro.",
    alreadyOpen:
      "Você já tem um pedido aberto com esse parceiro. Para mudar os dados enviados, revogue e peça de novo.",
    deliveryFailed:
      "Não conseguimos confirmar o envio ao parceiro. Tente de novo em alguns minutos: o pedido não vai em dobro.",
    notFound: "Pedido não encontrado.",
  },
} as const;
