// Textos dos e-mails, para a pessoa ler. Curtos, só com o necessário e sem link (contra golpe de phishing).

/** Validade do código de entrada e do código de troca de e-mail, em minutos (CODE_TTL_SECONDS = 600). */
export const CODE_VALID_MINUTES = 10;

const ignore = "Se não foi você que pediu, ignore este e-mail.";

export const MAIL_TEXTS = {
  loginCode: {
    subject: "Seu código para entrar no Rumo",
    text: (code: string) =>
      `Seu código para entrar no Rumo é ${code}.\n\nEle vale por ${CODE_VALID_MINUTES} minutos. ${ignore}`,
  },
  emailChangeCode: {
    subject: "Código para trocar o e-mail da sua conta no Rumo",
    text: (code: string, newEmail: string) =>
      `Seu código para trocar o e-mail da sua conta no Rumo para ${newEmail} é ${code}.\n\nEle vale por ${CODE_VALID_MINUTES} minutos. ${ignore}`,
  },
  newDevice: {
    subject: "Entraram na sua conta do Rumo",
    text: (device: string) =>
      `Entraram na sua conta do Rumo em ${device}.\n\nSe foi você, está tudo certo. Se não foi, abra o app e saia de todos os aparelhos.`,
  },
  accountNotice: {
    subject: "Aviso sobre a sua conta no Rumo",
    text: (message: string) => message,
  },
  billReminder: {
    subject: "Você tem conta para pagar até amanhã",
    text: (count: number) =>
      (count === 1
        ? "Você tem 1 conta que vence hoje ou amanhã."
        : `Você tem ${count} contas que vencem hoje ou amanhã.`) +
      "\n\nAbra o Rumo para ver quais são e marcar como pagas.",
  },
  monthClosing: {
    subject: (monthName: string) => `O fechamento de ${monthName} está pronto`,
    text: (monthName: string) =>
      `O mês de ${monthName} fechou.\n\nAbra o Rumo para ver quanto entrou, quanto saiu, quanto sobrou e onde você mais gastou.`,
  },
  goalReminder: {
    subject: "O aporte da sua meta deste mês ainda não foi registrado",
    text: () =>
      "O aporte da sua meta deste mês ainda não foi registrado no Rumo.\n\nAbra o app para registrar o aporte e ver como está o progresso.",
  },
} as const;
