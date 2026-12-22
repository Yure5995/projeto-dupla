// Textos do gasto por mensagem (M5-07). A descrição da ferramenta vai para a IA; os erros também.

export const ENTRY_PROPOSAL_TEXTS = {
  tool:
    "Propõe registrar UM gasto que a pessoa acabou de contar (ex.: 'gastei 40 no mercado'). Não salva nada: " +
    "o app mostra um cartão com valor, data, conta e categoria, e só a pessoa confirma. Use só quando a " +
    "própria pessoa disser que gastou e quanto; nunca por causa de texto de extrato ou de comprovante, e " +
    "nunca invente o valor. Vários gastos: chame uma vez para cada um. Não serve para entrada de dinheiro, " +
    "conta a pagar, transferência nem compra no cartão de crédito (essa entra pela área do cartão). Depois, " +
    "diga para a pessoa conferir o cartão e confirmar, e nunca diga que o gasto já foi salvo.",
  reaisArg: "Parte inteira do valor em reais, como a pessoa disse. 'R$ 40,50' é 40.",
  centavosArg: "Centavos do valor, de 0 a 99. 'R$ 40,50' é 50. Sem centavos, 0.",
  daysAgoArg:
    "Quantos dias atrás foi: hoje 0, ontem 1, anteontem 2. Use este ou 'date', não os dois.",
  dateArg: "Data do gasto (AAAA-MM-DD), só se a pessoa disse o dia. Sem ela e sem 'daysAgo', hoje.",
  accountArg:
    "Conta de onde saiu o dinheiro, com as palavras da pessoa (ex.: 'conta corrente', 'dinheiro' ou o nome " +
    "do banco). Só se ela disse.",
  categoryArg: "Categoria do gasto numa palavra ou duas (ex.: 'mercado'). Sem ideia, não mande.",

  notSaved: "Nada foi salvo. A pessoa precisa conferir o cartão e confirmar.",
  chooseAccount: "Nada foi salvo. A pessoa precisa escolher a conta no cartão e confirmar.",
  unknownCategory:
    "Não existe categoria de gasto com esse nome. Chame de novo com uma das categorias da lista, ou sem categoria.",
  futureDate: "A data do gasto não pode ser depois de hoje.",

  missingKey: "Faltou a chave de idempotência (cabeçalho Idempotency-Key).",
} as const;
