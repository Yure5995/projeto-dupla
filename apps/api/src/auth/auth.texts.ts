// Textos da área de login, para a pessoa ler. A web mostra o `message` direto.
export const AUTH_TEXTS = {
  invalidCode: "Código errado. Confira e tente de novo.",
  codeExpired: "Esse código venceu. Peça um novo.",
  tooManyAttempts: "Muitas tentativas erradas. Peça um novo código.",
  tooManyRequests: "Espere um pouco para pedir outro código.",
  codeNotSent:
    "Não conseguimos enviar o e-mail com o código agora. Tente de novo em instantes. Se continuar, confira o endereço.",
  consentRequired: "Para criar a conta, aceite os termos e confirme que tem 18 anos ou mais.",
  cpfRequired: "Para criar a conta, informe o seu CPF.",
  // Não diz que o CPF já tem conta: quem digita pode não ser a pessoa dona dele.
  signupRefused:
    "Não deu para criar a conta com esses dados. Confira o CPF e tente de novo. Se continuar, fale com o suporte.",
  // Passe vencido, já usado ou de outro e-mail, ou e-mail que ganhou conta nesse meio-tempo.
  signupExpired: "Este cadastro não vale mais. Peça um novo código para continuar.",
  unauthenticated: "Entre na sua conta para continuar.",
  sessionExpired: "Sua sessão venceu. Entre de novo.",
  sessionRevoked: "Você saiu da conta neste aparelho. Entre de novo.",
  sessionNotFound: "Não encontramos esse aparelho.",
  unknownDevice: "Aparelho desconhecido",
  emailChangeCode: (newEmail: string, code: string) =>
    `Código para trocar o e-mail da sua conta Rumo para ${newEmail}: ${code}. Ele não serve para entrar. Nunca passe este código a ninguém. Se não foi você, ignore este e-mail.`,
  noticeEmailAlreadyHasAccount:
    "Alguém pediu para usar este e-mail numa conta Rumo, mas ele já é de outra conta. Nada mudou. Se não foi você, ignore este e-mail.",
  sameEmail: "Esse já é o e-mail da sua conta.",
  emailChangePending: "Já tem uma troca de e-mail marcada. Cancele antes de pedir outra.",
  emailChangeNotFound: "Não há troca de e-mail em andamento.",
  noticeEmailChangeScheduled: (newEmail: string, when: string) =>
    `Pediram para trocar o e-mail da sua conta Rumo para ${newEmail}. A troca acontece em ${when}. Se não foi você, entre no app e cancele.`,
  noticeEmailChangeCancelled: "A troca de e-mail da sua conta Rumo foi cancelada. Nada mudou.",
  noticeEmailChangeCompleted: (newEmail: string) =>
    `O e-mail da sua conta Rumo agora é ${newEmail}. Este e-mail não entra mais na conta, e os outros aparelhos saíram da conta.`,
  noticeEmailChangeFailed:
    "Não deu para trocar o e-mail da sua conta Rumo: o e-mail novo já é de outra conta. Nada mudou.",
} as const;
