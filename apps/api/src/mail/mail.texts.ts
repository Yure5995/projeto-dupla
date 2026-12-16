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
} as const;
