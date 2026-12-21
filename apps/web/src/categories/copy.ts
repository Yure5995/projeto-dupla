// Textos da tela de categorias (M2-16), para a pessoa ler.
export const categoriesCopy = {
  title: "Categorias",
  open: "Ver e organizar as categorias",
  intro:
    "As categorias separam para onde vai e de onde vem o seu dinheiro. Dá para criar, renomear, trocar ícone e cor, e ocultar as que você não usa.",
  mockNotice: "Prévia com dados de exemplo: o que você mudar aqui some ao recarregar a página.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  expense: "Gastos",
  income: "Entradas",
  empty: "Nenhuma categoria aqui ainda.",
  showHidden: (count: number) =>
    count === 1 ? "Mostrar a categoria oculta" : `Mostrar as ${count} categorias ocultas`,
  hiddenTag: "Oculta",
  hiddenHint: "Não aparece na hora de lançar. Os lançamentos antigos continuam com ela.",
  childCount: (count: number) => (count === 1 ? "1 subcategoria" : `${count} subcategorias`),
  // Ações
  edit: "Editar",
  editLabel: (name: string) => `Editar ${name}`,
  hide: "Ocultar",
  hideLabel: (name: string) => `Ocultar ${name}`,
  show: "Mostrar",
  showLabel: (name: string) => `Mostrar ${name} de novo`,
  addMain: (kind: "expense" | "income") =>
    kind === "expense" ? "Nova categoria de gasto" : "Nova categoria de entrada",
  addChild: "Nova subcategoria",
  addChildLabel: (name: string) => `Nova subcategoria em ${name}`,
  // Formulário
  formNew: (kind: "expense" | "income") =>
    kind === "expense" ? "Nova categoria de gasto" : "Nova categoria de entrada",
  formNewChild: (parent: string) => `Nova subcategoria em ${parent}`,
  formEdit: (name: string) => `Editar ${name}`,
  name: "Nome",
  nameHint: "Até 60 letras.",
  icon: "Ícone",
  noIcon: "Sem ícone",
  color: "Cor",
  noColor: "Sem cor",
  save: "Salvar",
  saving: "Salvando…",
  cancel: "Cancelar",
  noName: "Dê um nome para a categoria.",
  longName: "Use até 60 letras no nome.",
  // Avisos depois de salvar
  created: (name: string) => `Categoria ${name} criada.`,
  saved: (name: string) => `${name} salva.`,
  hidden: (name: string) => `${name} ficou oculta.`,
  shown: (name: string) => `${name} aparece de novo.`,
} as const;
