// Textos da área de categorias, para a pessoa ler.
export const CATEGORY_TEXTS = {
  notFound: "Não encontramos essa categoria.",
  nameTaken: "Já existe uma categoria com esse nome aqui.",
  invalidParent:
    "Escolha uma categoria principal do mesmo tipo (gasto ou entrada). Subcategoria não tem subcategoria.",
  versionConflict: "Essa categoria mudou em outro aparelho. Recarregue e tente de novo.",
} as const;

/**
 * Nomes das categorias padrão (RF-CAT-01 e RF-CAT-03), pela chave `systemKey`.
 * Eles são copiados para o espaço da pessoa, que pode renomear ou ocultar cada um.
 */
export const DEFAULT_CATEGORY_NAMES = {
  housing: "Moradia",
  rent: "Aluguel",
  condo: "Condomínio",
  home_maintenance: "Manutenção da casa",
  food: "Alimentação",
  groceries: "Mercado",
  restaurants: "Restaurantes",
  delivery: "Delivery",
  transport: "Transporte",
  fuel: "Combustível",
  public_transport: "Transporte público",
  ride_apps: "Aplicativos de corrida",
  vehicle_maintenance: "Manutenção do veículo",
  health: "Saúde",
  pharmacy: "Farmácia",
  health_insurance: "Plano de saúde",
  medical: "Consultas e exames",
  education: "Educação",
  courses: "Cursos",
  school: "Escola e faculdade",
  books: "Livros",
  leisure: "Lazer",
  outings: "Passeios",
  streaming: "Streaming",
  travel: "Viagens",
  shopping: "Compras",
  clothing: "Roupas",
  electronics: "Eletrônicos",
  home_items: "Coisas para casa",
  bills: "Contas",
  electricity: "Luz",
  water: "Água",
  internet: "Internet",
  phone: "Celular",
  other_expense: "Outros",
  salary: "Salário",
  extra_income: "Extra",
  refund: "Reembolso",
  investment_income: "Rendimento",
  other_income: "Outros",
} as const;
