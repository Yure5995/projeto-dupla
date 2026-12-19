// Textos do painel interno, na API e no script.
export const ADMIN_TEXTS = {
  issuer: "Rumo Painel",
  adminOnly: "Esta área é só para administradores.",
  secondFactorRequired: "Digite o código do app autenticador para continuar.",
  invalidCode: "Código errado, vencido ou já usado. Espere o próximo no app autenticador.",
  invalidSetupCode: "Código de cadastro errado ou vencido. Peça outro a quem cuida do painel.",
  locked: "Muitas tentativas erradas. Espere alguns minutos e tente de novo.",
  alreadySet: "O segundo fator já está cadastrado. Para trocar, peça a quem cuida do painel.",
  setupMissing: "Cadastre o app autenticador primeiro.",

  script: {
    usage: "Uso: admins.js conceder | redefinir | retirar",
    askEmail: "E-mail da conta: ",
    noAccount: "Não há conta com esse e-mail. A pessoa precisa criar a conta no app primeiro.",
    alreadyAdmin: "Essa conta já é admin. Para cadastrar o segundo fator de novo, use redefinir.",
    notAdmin: "Essa conta não é admin.",
    noTerminal:
      "Rode direto num terminal: o código de cadastro não pode ir para arquivo nem para log. No Windows, use o PowerShell.",
    database: (name: string) => `Banco: ${name}`,
    granted: "Papel de admin concedido.",
    reset: "Segundo fator apagado e sessões do painel encerradas.",
    revoked: "Papel de admin retirado e sessões do painel encerradas.",
    setupCode: (code: string, hours: number) =>
      `Código de cadastro (vale ${hours} horas, aparece só agora): ${code}\nPasse à pessoa por ligação ou ao vivo, nunca por e-mail.`,
  },
} as const;
