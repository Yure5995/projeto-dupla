// Textos da tela de direitos do titular (M7-12, RNF-SEG-36), para a pessoa ler.
export const rightsCopy = {
  title: "Seus direitos sobre os dados",
  open: "Ver seus direitos",
  card: "Seus dados",
  mockNotice: "Prévia com dados de exemplo: use o código 123456. Nada é apagado de verdade.",
  loading: "Carregando…",
  back: "Voltar para Mais",

  deadlineHeading: "Prazo",
  deadline:
    "A lei dá até 15 dias para atender cada pedido. Aqui, a cópia sai na hora, a correção você faz direto no app e a exclusão acontece 24 horas depois de confirmada.",

  code: "Código de 6 números",
  sendCode: "Mandar código para o meu e-mail",
  resend: "Mandar outro código",
  sending: "Mandando…",
  codeSent: "Mandamos um código para o e-mail da sua conta. Ele vale por 10 minutos.",
  identityHint: "Para sua segurança, confirmamos que é você com um código novo no e-mail.",

  exportHeading: "Cópia dos seus dados",
  exportIntro:
    "Baixe tudo o que o Rumo guarda sobre você: conta, lançamentos, cartões, metas e o resto. Os valores vêm em centavos.",
  format: "Formato do arquivo",
  json: "JSON (para levar a outro app)",
  csv: "CSV (para abrir na planilha)",
  download: "Baixar meus dados",
  downloading: "Preparando o arquivo…",
  downloaded: (fileName: string) => `Pronto: o arquivo ${fileName} foi baixado.`,

  correctHeading: "Corrigir seus dados",
  correctIntro:
    "Você mesmo corrige o que cadastrou, na hora. Lançamentos, contas, cartões e metas se corrigem na tela de cada um.",
  correctProfile: "Corrigir nome e cidade no perfil",

  revokeHeading: "Retirar um aceite",
  revokeIntro:
    "Para ter a conta, você aceitou os termos de uso e a política de privacidade. Eles são necessários para o Rumo funcionar, então retirá-los é o mesmo que apagar a conta, logo abaixo.",
  partnersIntro:
    "O envio dos seus dados a um parceiro é opcional: dá para ver quem recebeu, o que foi e revogar.",
  partnersOpen: "Ver quem recebeu meus dados",

  deleteHeading: "Apagar a conta",
  deleteIntro:
    "Apaga a conta e os seus dados. Num espaço dividido com outras pessoas, o que é do espaço fica com elas. Depois de confirmar, você tem 24 horas para desistir, e avisamos por e-mail.",
  deleteConfirm: "Apagar minha conta",
  deleting: "Confirmando…",
  scheduled: (when: string) =>
    `A exclusão da sua conta está marcada para ${when}. Até lá, você ainda pode desistir.`,
  cancel: "Desistir da exclusão",
  cancelling: "Cancelando…",
  cancelled: "A exclusão foi cancelada. Nada foi apagado.",
  retry: "Tentar de novo",

  wrongCode: "Código errado. Confira e tente de novo.",
} as const;
