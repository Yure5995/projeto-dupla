// Textos do painel interno (M7-04).
export const adminCopy = {
  title: "Painel interno",
  tab: "Painel interno · Rumo",
  loading: "Carregando…",
  retry: "Tentar de novo",
  menu: "Menu do painel",
  menuItems: [
    { href: "/painel", label: "Início" },
    { href: "/painel/encaminhamentos", label: "Encaminhamentos" },
    { href: "/painel/parceiros", label: "Parceiros" },
    { href: "/painel/conversas", label: "Conversas da IA" },
  ],
  logout: "Sair do painel",
  signedOut: "Você saiu do painel.",

  login: {
    title: "Entrar no painel",
    heading: "Entrada de administradores",
    mockNotice:
      'Modo de teste, sem servidor: nenhum e-mail é enviado. O código do e-mail é 000000, o do app autenticador é 123456 e o de cadastro é TESTE. Um e-mail que começa com "novo" simula o primeiro acesso, um que começa com "comum", quem não é admin, e um que começa com "erro", a auditoria fora do ar.',
    intro: "Digite o e-mail da sua conta. Enviamos um código de 6 números.",
    email: "E-mail",
    request: "Receber código",
    codeSent: (email: string) => `Enviamos um código para ${email}. Ele vale por 10 minutos.`,
    emailCode: "Código de 6 números do e-mail",
    next: "Continuar",
    busy: "Conferindo…",
    setupIntro:
      "Este é o seu primeiro acesso. Digite o código de cadastro que você recebeu por ligação ou ao vivo de quem cuida do painel.",
    setupCode: "Código de cadastro",
    scanIntro:
      "Abra o app autenticador no celular e leia o QR code. Esta é a única vez que ele aparece.",
    qr: "QR code para cadastrar o painel no app autenticador",
    manual: "Não consegue ler? Digite esta chave no app:",
    confirmCode: "Código de 6 números que apareceu no app",
    confirm: "Confirmar e entrar",
    secondFactorIntro: "Agora abra o app autenticador no celular.",
    secondFactor: "Código de 6 números do app autenticador",
    enter: "Entrar",
    lostPhone: "Perdeu o celular? Peça a quem cuida do painel para refazer o cadastro.",
    restart: "Começar de novo",
  },

  home: {
    account: "Sua conta",
    email: "E-mail",
    masked:
      "Dados pessoais aparecem escondidos. Cada vez que você usa Mostrar, isso fica registrado.",
    session:
      "Você sai do painel sozinho depois de 15 minutos sem uso, ou 4 horas depois de entrar.",
  },

  reveal: {
    show: "Mostrar",
    showLabel: (label: string) => `Mostrar ${label}`,
    hide: "Esconder",
    hideLabel: (label: string) => `Esconder ${label}`,
    busy: "Registrando…",
  },
};
