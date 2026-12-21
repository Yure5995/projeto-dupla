// Textos das telas de encaminhamentos e parceiros do painel (M7-08, RF-ADM-03 e 04).

export const leadStatusLabels = {
  sending: "Enviando",
  failed: "Falhou o envio",
  sent: "Enviado ao parceiro",
  in_conversation: "Em conversa",
  contracted: "Contratou",
  gave_up: "Desistiu",
} as const;

export const pathLabels: Record<string, string> = {
  savings: "Juntar e comprar à vista",
  consortium: "Consórcio",
  consortium_bid: "Consórcio com lance",
  financing_price: "Financiamento Price",
  financing_sac: "Financiamento SAC",
};

export const kindLabels = { consortium: "Consórcio", financing: "Financiamento" } as const;

export const assetLabels = {
  car: "Carro",
  motorcycle: "Moto",
  real_estate: "Imóvel",
} as const;

export const partnersCopy = {
  network: "Não deu para falar com o servidor. Tente de novo em instantes.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  saving: "Salvando…",

  leads: {
    title: "Encaminhamentos",
    intro:
      "Pedidos para falar com um parceiro. A lista não mostra quem pediu, e abrir a lista fica registrado na auditoria.",
    filters: "Filtrar",
    status: "Estado",
    partner: "Parceiro",
    all: "Todos",
    empty: "Nenhum pedido com esse filtro.",
    count: (shown: number) => (shown === 1 ? "1 pedido na tela" : `${shown} pedidos na tela`),
    more: "Carregar mais",
    path: "Caminho",
    createdAt: "Pedido em",
    sentAt: "Chegou ao parceiro em",
    closedAt: "Encerrado em",
    revoked: "A pessoa revogou o aceite. O pedido fica só como registro.",
    notSent: "Ainda não chegou ao parceiro, então o estado não muda.",
    newStatus: "Novo estado",
    change: "Mudar estado",
    changeLabel: (partner: string, createdAt: string) =>
      `Mudar estado do pedido para ${partner} de ${createdAt}`,
    changed: (status: string) => `Estado mudou para ${status}.`,
    unchanged: "O pedido já estava nesse estado.",
    closesHint: "Contratou e Desistiu encerram o pedido. Voltar para outro estado reabre.",
  },

  partners: {
    title: "Parceiros",
    intro:
      "Parceiros que aparecem no comparador, com as taxas e a comissão de cada bem. A taxa que já vale não muda: para trocar, cadastre outra com data de hoje em diante.",
    empty: "Nenhum parceiro cadastrado ainda.",
    key: "Chave",
    kind: "Tipo",
    contact: "E-mail de contato",
    noContact: "Sem e-mail de contato",
    maskedContact: "O e-mail aparece escondido, como todo e-mail no painel.",
    fictitious: "Fictício (só para teste)",
    active: "Aparece no comparador",
    inactive: "Fora do comparador",
    terms: "Taxas",
    termsCaption: (name: string) => `Taxas de ${name}`,
    asset: "Bem",
    validFrom: "Vale a partir de",
    situation: "Situação",
    current: "Vale hoje",
    future: "Ainda não vale",
    past: "Histórico",
    maxMonths: "Prazo máximo",
    months: (count: number) => `${count} meses`,
    commission: "Comissão",
    adminFee: "Taxa de administração",
    reserveFund: "Fundo de reserva",
    monthlyRate: "Juros ao mês",
    upfrontFees: "Tarifas na contratação",
    monthlyFees: "Tarifas por mês",
    iof: "IOF",

    edit: "Mudar dados",
    editTitle: (name: string) => `Mudar dados de ${name}`,
    name: "Nome",
    newContact: "Novo e-mail de contato",
    newContactHint: "Deixe em branco para manter o atual.",
    removeContact: "Apagar o e-mail de contato",
    showInComparator: "Aparece no comparador",
    save: "Salvar mudanças",
    nothingChanged: "Nada mudou. Mude o nome, o e-mail ou se aparece no comparador.",
    saved: "Dados salvos.",
    cancel: "Cancelar",

    addTerms: "Cadastrar taxa",
    addTermsTitle: (name: string) => `Cadastrar taxa de ${name}`,
    termsCreated: "Taxa cadastrada.",
    termsUpdated: "Taxa futura corrigida.",

    create: "Novo parceiro",
    keyHint: "Letras minúsculas, números e hífen. Não muda depois.",
    fictitiousHint:
      "Marque para parceiro de teste. Parceiro fictício só aceita e-mail de teste (ex.: contato@parceiro.test).",
    contactOptional: "E-mail de contato (opcional)",
    termsLine: (index: number) => `Taxa ${index}`,
    addLine: "Mais uma taxa",
    removeLine: (index: number) => `Tirar a taxa ${index}`,
    createSubmit: "Cadastrar parceiro",
    created: (name: string) => `${name} cadastrado.`,
    ratePlaceholder: "ex.: 1,5",
    feePlaceholder: "ex.: 1.000,00",
    rateHint: "Taxas em %, com até 2 casas depois da vírgula. Tarifas em R$.",

    errors: {
      name: "Digite o nome do parceiro.",
      key: "A chave usa letras minúsculas, números e hífen, sem espaço (ex.: consorcio-azul).",
      email: "Confira o e-mail de contato.",
      date: "Escolha a data em que a taxa começa a valer.",
      months: (max: number) => `O prazo máximo vai de 1 a ${max} meses.`,
      rate: (field: string) => `${field}: digite uma taxa de 0 a 100, como 1,5.`,
      fee: (field: string) => `${field}: digite um valor em reais, como 1.000,00.`,
    },
  },
};
