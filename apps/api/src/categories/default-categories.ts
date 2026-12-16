import { DEFAULT_CATEGORY_NAMES } from "./categories.texts";

export type DefaultCategoryKey = keyof typeof DEFAULT_CATEGORY_NAMES;

export interface DefaultCategory {
  key: DefaultCategoryKey;
  kind: "expense" | "income";
  icon: string;
  children: DefaultCategoryKey[];
}

/**
 * Categorias que todo espaço ganha ao começar (RF-CAT-01 e RF-CAT-03): as de gasto com subcategorias,
 * e as de entrada separadas. A ordem aqui é a ordem na tela.
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategory[] = [
  {
    key: "housing",
    kind: "expense",
    icon: "home",
    children: ["rent", "condo", "home_maintenance"],
  },
  {
    key: "food",
    kind: "expense",
    icon: "utensils",
    children: ["groceries", "restaurants", "delivery"],
  },
  {
    key: "transport",
    kind: "expense",
    icon: "car",
    children: ["fuel", "public_transport", "ride_apps", "vehicle_maintenance"],
  },
  {
    key: "health",
    kind: "expense",
    icon: "heart-pulse",
    children: ["pharmacy", "health_insurance", "medical"],
  },
  {
    key: "education",
    kind: "expense",
    icon: "graduation-cap",
    children: ["courses", "school", "books"],
  },
  {
    key: "leisure",
    kind: "expense",
    icon: "party-popper",
    children: ["outings", "streaming", "travel"],
  },
  {
    key: "shopping",
    kind: "expense",
    icon: "shopping-bag",
    children: ["clothing", "electronics", "home_items"],
  },
  {
    key: "bills",
    kind: "expense",
    icon: "receipt",
    children: ["electricity", "water", "internet", "phone"],
  },
  { key: "other_expense", kind: "expense", icon: "ellipsis", children: [] },
  { key: "salary", kind: "income", icon: "briefcase", children: [] },
  { key: "extra_income", kind: "income", icon: "sparkles", children: [] },
  { key: "refund", kind: "income", icon: "rotate-ccw", children: [] },
  { key: "investment_income", kind: "income", icon: "trending-up", children: [] },
  { key: "other_income", kind: "income", icon: "ellipsis", children: [] },
];
