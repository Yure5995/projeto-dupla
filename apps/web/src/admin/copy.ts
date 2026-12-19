// Textos do painel interno (M7-04), para a dupla ler. Mensagens de erro da API chegam prontas em `message`.
export const adminCopy = {
  title: "Painel interno",
  menu: "Menu do painel",
  overview: "Visão geral",
  backToApp: "Voltar ao app",
  loading: "Carregando…",
  mockNotice:
    'Modo de teste, sem servidor: nenhum e-mail é enviado. O código do e-mail e o do app autenticador são 000000, e o código de cadastro é TESTE-CADASTRO. Para simular o primeiro acesso, use um e-mail que comece com "novo".',
  // Entrada
  loginTitle: "Entrar no painel",
  loginIntro:
    "Só quem tem o papel de admin entra. Primeiro o código por e-mail, depois o código do app autenticador.",
  email: "E-mail",
  emailPlaceholder: "voce@exemplo.com",
  request: "Receber código",
  sending: "Enviando…",
  codeSent: (email: string) => `Enviamos um código para ${email}. Ele vale por 10 minutos.`,
  emailCode: "Código de 6 números do e-mail",
  verifyEmail: "Confirmar código",
  checking: "Conferindo…",
  back: "Usar outro e-mail",
  retryIn: (seconds: number) => `Tente de novo em ${seconds} s`,
  // Segundo fator
  secondFactorTitle: "Código do app autenticador",
  secondFactorIntro: "Abra o app autenticador no celular e digite o código de 6 números do Rumo.",
  totpCode: "Código do app autenticador",
  enter: "Entrar",
  setupTitle: "Cadastrar o app autenticador",
  setupIntro:
    "É o seu primeiro acesso. Digite o código de cadastro que recebeu por ligação ou ao vivo de quem deu o seu acesso.",
  setupCode: "Código de cadastro",
  continue: "Continuar",
  qrIntro:
    "No app autenticador do celular, leia o QR code abaixo. Se não der para ler, digite a chave à mão.",
  qrLabel: "QR code para cadastrar o Rumo no app autenticador",
  secretLabel: "Chave para digitar à mão",
  confirmSetup: "Confirmar e entrar",
  qrWarning: "Não tire foto nem print desta tela: quem tiver a chave consegue gerar os códigos.",
  // Dentro
  signedIn: "Você entrou no painel.",
  account: "Sua conta no painel",
  emailLabel: "E-mail",
  reveal: "Mostrar",
  revealLabel: "Mostrar o e-mail completo",
  revealing: "Mostrando…",
  revealedNote: "Fica registrado na auditoria que você viu este dado.",
  sessionUntil: (time: string) => `A sessão acaba às ${time}, ou antes se ficar 15 minutos parada.`,
  logout: "Sair do painel",
  signedOut: "Você saiu do painel.",
  sessionEnded: "Sua sessão do painel acabou. Entre de novo.",
  unexpected: "Não deu para falar com o servidor. Tente de novo em instantes.",
};
