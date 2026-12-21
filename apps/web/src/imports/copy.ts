// Textos da tela de importação de extrato (M3-18), para a pessoa ler.
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const importsCopy = {
  title: "Importar extrato",
  open: "Importar extrato do banco",
  back: "Voltar aos lançamentos",
  mockNotice:
    "Prévia com dados de exemplo: o arquivo não é lido, e o que você importar aqui some ao recarregar a página.",
  loading: "Carregando…",
  unexpected: "Não deu para falar com o servidor. Tente de novo em instantes.",
  // 1. Escolher
  choose: "Escolha o extrato",
  intro:
    "Baixe o extrato no site ou no app do seu banco, em OFX ou CSV, e envie aqui. Nada entra antes de você conferir.",
  account: "Conta do extrato",
  noAccounts: "Cadastre uma conta antes de importar um extrato.",
  file: "Arquivo do extrato (OFX ou CSV, até 10 MB)",
  missingFile: "Escolha o arquivo do extrato.",
  tooBig: "Esse arquivo passa de 10 MB. Baixe um período menor no banco.",
  unreadable: "Não deu para abrir esse arquivo. Escolha o arquivo de novo.",
  send: "Ver a prévia",
  sending: "Lendo o extrato…",
  // Colunas do CSV
  columns: "O que é cada coluna",
  columnsIntro: "Esse arquivo é um CSV. Confira se escolhemos as colunas certas.",
  sample: "Começo do arquivo",
  columnNumber: (n: number) => `Coluna ${n}`,
  columnOption: (name: string, example: string) => (example ? `${name} (ex.: ${example})` : name),
  chooseColumn: "Escolha a coluna",
  dateColumn: "Data",
  amountColumn: "Valor",
  descriptionColumn: "Descrição (opcional)",
  noDescription: "Sem descrição",
  hasHeader: "A primeira linha não é um lançamento",
  dateFormat: "Como a data está escrita",
  dateFormats: {
    dmy: "Dia/mês/ano (31/12/2026)",
    ymd: "Ano-mês-dia (2026-12-31)",
    mdy: "Mês/dia/ano (12/31/2026)",
  },
  decimal: "Como os centavos estão escritos",
  decimals: { ",": "Com vírgula (10,50)", ".": "Com ponto (10.50)" },
  missingColumns: "Diga qual coluna é a data e qual é o valor.",
  sameColumns: "Escolha colunas diferentes para a data, o valor e a descrição.",
  // 2. Prévia
  preview: "Confira antes de importar",
  previewIntro: "Desmarque o que não deve entrar e corrija a categoria se precisar.",
  allDuplicated: "Tudo deste extrato já entrou nesta conta. Não há nada novo para importar.",
  include: (name: string) => `Importar ${name}`,
  noDescriptionLine: "Sem descrição",
  category: (name: string) => `Categoria de ${name}`,
  noCategory: "Sem categoria",
  fromRule: "Sugerida por uma regra sua",
  fromHistory: "Sugerida pelo que você já usou",
  more: (n: number) => `Mostrar mais (${plural(n, "linha", "linhas")})`,
  income: "Entradas",
  expense: "Gastos",
  duplicates: (n: number) =>
    plural(n, "linha repetida fica de fora", "linhas repetidas ficam de fora"),
  duplicatesHint: "Já entraram nesta conta em outra importação, ou aparecem duas vezes no arquivo.",
  skipped: (n: number) => plural(n, "linha não foi entendida", "linhas não foram entendidas"),
  skippedLine: (position: number, message: string) => `Linha ${position}: ${message}`,
  confirm: (n: number) => `Importar ${plural(n, "lançamento", "lançamentos")}`,
  confirming: "Importando…",
  nothingSelected: "Marque pelo menos um lançamento para importar.",
  cancel: "Escolher outro arquivo",
  // Regra a partir da correção (RF-LAN-11)
  rule: "Usar sempre essa categoria quando a descrição tiver:",
  ruleSave: "Criar regra",
  ruleShort: "Escreva pelo menos 2 letras ou números.",
  ruleSaved: "Regra criada. Ela já vale para as outras linhas deste extrato.",
  ruleSavedNoRefresh:
    "Regra criada, mas não deu para atualizar a prévia. Envie o arquivo de novo para ver as categorias certas.",
  // 3. Pronto
  done: "Extrato importado",
  created: (n: number) => plural(n, "lançamento entrou.", "lançamentos entraram."),
  duplicatesDone: (n: number) =>
    plural(
      n,
      "já tinha entrado antes e ficou de fora.",
      "já tinham entrado antes e ficaram de fora.",
    ),
  excludedDone: (n: number) =>
    plural(n, "ficou de fora porque você desmarcou.", "ficaram de fora porque você desmarcou."),
  suggestionsFound: (n: number) =>
    n === 1
      ? "Encontramos 1 gasto que se repete e pode ser uma assinatura."
      : `Encontramos ${n} gastos que se repetem e podem ser assinaturas.`,
  suggestionsLink: "Responder em Contas recorrentes",
  seeEntries: "Ver lançamentos",
  another: "Importar outro extrato",
} as const;
