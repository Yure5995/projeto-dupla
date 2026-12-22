// Textos da área de direitos do titular (M7-11), para a pessoa ler.

const when = (date: Date) =>
  date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });

const day = (date: Date) => date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export const PRIVACY_TEXTS = {
  deletionAlreadyScheduled:
    "A exclusão da sua conta já está marcada. Para desistir, cancele a exclusão.",
  deletionNotFound: "Não há exclusão de conta marcada.",
  noCodeRequested: "Peça um código novo para continuar.",
  codeNotSent: "Não conseguimos enviar o e-mail com o código agora. Tente de novo em instantes.",
  exportFileName: "rumo-meus-dados",
  noticeDeletionScheduled: (effectiveAt: Date) =>
    `A exclusão da sua conta no Rumo foi confirmada e acontece em ${when(effectiveAt)}. ` +
    "Até lá, dá para cancelar no app. Se não foi você, entre no app agora e cancele.",
  noticeDeletionCancelled: "A exclusão da sua conta no Rumo foi cancelada. Nada foi apagado.",
  noticeDeletionCompleted:
    "Sua conta no Rumo e os seus dados foram apagados. As cópias de segurança vencem em até 30 dias.",
  noticeInactivityWarning: (deleteFrom: Date) =>
    "Faz muito tempo que a sua conta no Rumo não é usada. Se ela continuar parada, a conta e os " +
    `seus dados serão apagados a partir de ${day(deleteFrom)}. Para manter a conta, é só entrar no app.`,
  noticeInactivityDeleted:
    "Sua conta no Rumo ficou 2 anos sem uso e foi apagada, com os seus dados. " +
    "As cópias de segurança vencem em até 30 dias.",
} as const;
