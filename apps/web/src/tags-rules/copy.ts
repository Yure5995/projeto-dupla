// Textos da tela de tags e regras de categoria (M3-31), para a pessoa ler.
export const tagsRulesCopy = {
  title: "Tags e regras",
  open: "Organizar tags e regras de categoria",
  intro:
    "Aqui você renomeia e apaga as tags dos lançamentos e as regras que escolhem a categoria na importação do extrato.",
  mockNotice: "Prévia com dados de exemplo: o que você mudar aqui some ao recarregar a página.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  save: "Salvar",
  saving: "Salvando…",
  cancel: "Cancelar",
  remove: "Apagar",
  removeConfirm: "Sim, apagar",
  noChange: "Você ainda não mudou nada.",
  // Tags
  tags: "Tags",
  tagsEmpty: "Você ainda não tem tags. Dá para criar no formulário de lançamento.",
  tagUses: (count: number) =>
    count === 0
      ? "Nenhum lançamento"
      : count === 1
        ? "1 lançamento"
        : `${count.toLocaleString("pt-BR")} lançamentos`,
  rename: "Renomear",
  renameLabel: (name: string) => `Renomear a tag ${name}`,
  renameTitle: (name: string) => `Renomear ${name}`,
  tagName: "Nome da tag",
  tagNameHint: "Até 40 letras.",
  noTagName: "Dê um nome para a tag.",
  longTagName: "Use até 40 letras.",
  removeTagLabel: (name: string) => `Apagar a tag ${name}`,
  removeTagQuestion: (name: string) => `Apagar a tag ${name}?`,
  removeTagHint: (count: number) =>
    count === 0
      ? "Nenhum lançamento usa esta tag."
      : `Ela sai de ${count === 1 ? "1 lançamento" : `${count.toLocaleString("pt-BR")} lançamentos`}. Os lançamentos continuam iguais.`,
  tagRenamed: (name: string) => `A tag agora se chama ${name}.`,
  tagRemoved: (name: string) => `A tag ${name} foi apagada.`,
  // Regras
  rules: "Regras de categoria",
  rulesHint:
    "Na importação do extrato, a linha cuja descrição tem o texto da regra já vem com a categoria escolhida. Você sempre confere antes de confirmar.",
  rulesEmpty: "Você ainda não tem regras. Dá para criar uma corrigindo a categoria na importação.",
  ruleText: (pattern: string) => `Tem “${pattern}”`,
  ruleCategory: (name: string) => `vai para ${name}`,
  unknownCategory: "uma categoria que não existe mais",
  hiddenCategory: (name: string) => `${name} (oculta)`,
  hiddenCategoryHint:
    "A categoria desta regra está oculta, então a regra não sugere nada. Escolha outra ou mostre a categoria de novo.",
  edit: "Editar",
  editRuleLabel: (pattern: string) => `Editar a regra “${pattern}”`,
  editRuleTitle: (pattern: string) => `Editar a regra “${pattern}”`,
  pattern: "Texto na descrição",
  patternHint:
    "Fica guardado sem acento e em minúsculas, e vale para a palavra inteira: “uber” pega “UBER *TRIP”, mas não “uberlandia”.",
  patternPreview: (pattern: string) => `Vai ficar assim: “${pattern}”`,
  shortPattern: "Escreva pelo menos 2 letras ou números.",
  category: "Categoria",
  expenseGroup: "Gastos",
  incomeGroup: "Entradas",
  removeRuleLabel: (pattern: string) => `Apagar a regra “${pattern}”`,
  removeRuleQuestion: (pattern: string) => `Apagar a regra “${pattern}”?`,
  removeRuleHint:
    "As importações novas deixam de usar esta regra. Os lançamentos que já entraram não mudam.",
  ruleSaved: (pattern: string) => `Regra “${pattern}” salva.`,
  ruleRemoved: (pattern: string) => `A regra “${pattern}” foi apagada.`,
} as const;
