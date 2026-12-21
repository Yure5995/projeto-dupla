// Textos das ferramentas do assistente (M5-03). As descrições vão para a IA (ela escolhe a ferramenta por
// elas); os erros também, e ela conta à pessoa com as palavras dela.

export const AI_TOOLS_TEXTS = {
  monthSummary:
    "Retrato de um mês: quanto entrou, quanto saiu, quanto sobrou e quanto a pessoa deve. Usa a data do " +
    "lançamento (competência), conta o que já foi pago e o que está a pagar, e em 'owed' entram também os " +
    "gastos de meses anteriores ainda a pagar. Sem mês, o mês de hoje.",
  balances:
    "Saldo de agora de cada conta de dinheiro (corrente, poupança, dinheiro, carteira digital) e o total. " +
    "O saldo soma só o que já foi pago. Cartão de crédito não entra: a dívida do cartão aparece na fatura.",
  budget:
    "Orçamento de um mês: quanto ainda dá para gastar no mês e por dia, e cada limite por categoria com " +
    "o gasto, o que falta e o aviso (80% e 100%). Sem mês, o mês de hoje. 'exists' falso quer dizer que a " +
    "pessoa ainda não montou o orçamento do mês.",
  cashFlow:
    "Previsão do saldo das contas de dinheiro de hoje até daqui a alguns dias (padrão 30, até 90), com as " +
    "contas a pagar, as recorrentes e as faturas do cartão. Traz o saldo de agora, o primeiro dia negativo, " +
    "o dia de menor saldo, o saldo do último dia e só os dias em que entra ou sai dinheiro.",
  debts:
    "Dívidas cadastradas: tipo, parcela, parcelas restantes, saldo devedor e juros ao mês quando a pessoa " +
    "informou, juros estimados do mês, quanto da renda do mês cada parcela leva e qual é a mais cara.",
  plan:
    "Plano escolhido para a meta de compra (carro, moto ou imóvel): o caminho (juntar, consórcio, consórcio " +
    "com lance, financiamento Price ou SAC), a meta, a parcela, o prazo, em quantos meses a pessoa tem o bem, " +
    "o custo total, se a maior parcela cabe no que sobra por mês e as premissas usadas, como a conta saiu no " +
    "dia da escolha. 'chosen' falso quer dizer que a pessoa ainda não escolheu um caminho.",
  monthArg: "Mês no formato AAAA-MM. Sem ele, o mês de hoje (São Paulo).",
  daysArg: "Quantos dias depois de hoje, de 1 a 90. Sem ele, 30.",

  invalidArguments: "Os argumentos não estão no formato que a ferramenta pede.",
  unknownTool: "Essa ferramenta não existe.",
  tooManyCalls: "Muitas ferramentas pedidas de uma vez. Peça menos por vez.",
  toolFailed: "Não deu para ler esses números agora.",

  accountKinds: {
    checking: "conta corrente",
    savings: "poupança",
    cash: "dinheiro",
    digital_wallet: "carteira digital",
  },
  debtKinds: {
    payroll_loan: "consignado",
    personal_loan: "empréstimo pessoal",
    financing: "financiamento",
    credit_card: "cartão de crédito",
    overdraft: "cheque especial",
    other: "outra dívida",
  },
  pathKinds: {
    savings: "juntar",
    consortium: "consórcio",
    consortium_bid: "consórcio com lance",
    financing_price: "financiamento com parcela fixa (Price)",
    financing_sac: "financiamento com parcela que cai (SAC)",
  },
  goalKinds: {
    car: "carro",
    motorcycle: "moto",
    real_estate: "imóvel",
  },
  budgetLevels: {
    ok: "dentro do limite",
    warning: "chegou a 80% do limite",
    exceeded: "passou do limite",
  },
} as const;
