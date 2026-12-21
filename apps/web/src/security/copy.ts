// Textos da tela de segurança (M2-19), para a pessoa ler.
export const securityCopy = {
  title: "Segurança",
  open: "Aparelhos conectados e troca de e-mail",
  mockNotice:
    "Prévia com dados de exemplo: nenhum e-mail é enviado e o que você mudar some ao recarregar a página. Para confirmar a troca de e-mail, use o código 000000 nos dois campos.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  signIn: "Entrar",
  back: "Voltar para Mais",

  devices: {
    heading: "Aparelhos conectados",
    intro: "Estes aparelhos estão com a sua conta aberta. Não reconhece algum? Saia dele.",
    empty: "Nenhum aparelho conectado.",
    current: "Este aparelho",
    lastUsed: (when: string) => `Último uso: ${when}`,
    since: (when: string) => `Entrou em ${when}`,
    signOut: "Sair",
    signOutLabel: (device: string) => `Sair: ${device}`,
    signOutHere: "Sair deste aparelho",
    signingOut: "Saindo…",
    signedOutOne: (device: string) => `Pronto: ${device} saiu da sua conta.`,
    signOutAll: "Sair de todos os aparelhos",
    confirmAll:
      "Você vai sair de todos os aparelhos, este também, e vai precisar entrar de novo com um código.",
    confirmAllYes: "Sim, sair de todos",
    cancel: "Não sair",
    signedOutHere: "Você saiu deste aparelho.",
    signedOutAll: "Você saiu de todos os aparelhos.",
    signInAgain: "Entrar de novo",
  },

  email: {
    heading: "Trocar o e-mail",
    intro:
      "É assim que você recupera o acesso. Enviamos um código para o seu e-mail atual e outro para o novo. Com os dois, a troca fica marcada para 24 horas depois, e você pode cancelar até lá.",
    newEmail: "E-mail novo",
    placeholder: "voce@exemplo.com",
    request: "Enviar os códigos",
    sending: "Enviando…",
    codesSent: (email: string) =>
      `Enviamos um código para o seu e-mail atual e outro para ${email}. Eles valem por 10 minutos.`,
    awaiting: (email: string) => `Troca para ${email} esperando os códigos.`,
    oldCode: "Código do e-mail atual",
    newCode: "Código do e-mail novo",
    codeHint: "6 números cada um.",
    confirm: "Confirmar a troca",
    confirming: "Confirmando…",
    resend: "Pedir códigos novos",
    scheduled: (email: string, when: string) => `Troca para ${email} marcada para ${when}.`,
    scheduledHint:
      "Os dois e-mails receberam um aviso. Quando a troca acontecer, os outros aparelhos saem da conta e este continua dentro.",
    confirmed: "Troca confirmada.",
    cancel: "Cancelar a troca",
    cancelling: "Cancelando…",
    cancelled: "Troca de e-mail cancelada.",
    lostOldEmail:
      "Perdeu o acesso ao e-mail atual? A troca precisa dele. Fale com o suporte, que confere que a conta é sua.",
  },

  // Os mesmos textos que a API manda em `message` (apps/api/src/auth/auth.texts.ts), para o mock.
  mockErrors: {
    sameEmail: "Esse já é o e-mail da sua conta.",
    invalidCode: "Código errado. Confira e tente de novo.",
    codeExpired: "Esse código venceu. Peça um novo.",
    tooManyAttempts: "Muitas tentativas erradas. Peça um novo código.",
    emailChangeNotFound: "Não há troca de e-mail em andamento.",
    emailChangePending: "Já tem uma troca de e-mail marcada. Cancele antes de pedir outra.",
    sessionNotFound: "Não encontramos esse aparelho.",
  },
} as const;
