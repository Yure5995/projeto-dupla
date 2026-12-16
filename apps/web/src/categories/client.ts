// Cliente das categorias (M2-16, `GET/POST/PATCH /v1/categories` do M2-02). Mesmo jeito do cliente de
// lançamentos: fala com a API pelo próprio endereço (/api/*). Em produção é sempre a API; fora dela, sem
// NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com as categorias padrão.
import { call, type Result } from "../entries/client";

export type CategoryKind = "expense" | "income";

export interface CategoryView {
  id: string;
  parentId: string | null;
  kind: CategoryKind;
  name: string;
  /** Preenchido nas categorias padrão (RF-CAT-01, 03). A pessoa pode renomear e ocultar mesmo assim. */
  systemKey: string | null;
  icon: string | null;
  color: string | null;
  hidden: boolean;
  version: number;
  children: CategoryView[];
}

/** Criar: com `parentId` vira subcategoria e herda o tipo da principal. */
export interface NewCategory {
  name: string;
  kind?: CategoryKind;
  parentId?: string;
  icon?: string;
  color?: string;
}

/** Só o que mudou, mais a versão. `null` tira o ícone ou a cor. */
export interface CategoryChanges {
  version: number;
  name?: string;
  icon?: string | null;
  color?: string | null;
  hidden?: boolean;
}

export interface CategoriesClient {
  readonly mock: boolean;
  list(): Promise<Result<CategoryView[]>>;
  create(input: NewCategory): Promise<Result<CategoryView>>;
  update(id: string, changes: CategoryChanges): Promise<Result<CategoryView>>;
}

export const httpCategoriesClient: CategoriesClient = {
  mock: false,
  async list() {
    const result = await call<{ items: CategoryView[] }>("GET", "/categories");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  create: (input) => call<CategoryView>("POST", "/categories", input),
  update: (id, changes) => call<CategoryView>("PATCH", `/categories/${id}`, changes),
};

// Mesmas mensagens da API (categories.texts.ts), para o mock se comportar igual.
const mockTexts = {
  notFound: "Não encontramos essa categoria.",
  nameTaken: "Já existe uma categoria com esse nome aqui.",
  invalidParent:
    "Escolha uma categoria principal do mesmo tipo (gasto ou entrada). Subcategoria não tem subcategoria.",
  versionConflict: "Essa categoria mudou em outro aparelho. Recarregue e tente de novo.",
  noKind: "Diga se é categoria de gasto ou de entrada",
};

/** Mock em memória, com parte das categorias padrão do M2-02. Some ao recarregar a página. */
export function createMockCategoriesClient(): CategoriesClient {
  let next = 1;
  const make = (
    name: string,
    kind: CategoryKind,
    icon: string | null,
    parentId: string | null = null,
  ): CategoryView => ({
    id: `cat-${next++}`,
    parentId,
    kind,
    name,
    systemKey: `mock_${next}`,
    icon,
    color: null,
    hidden: false,
    version: 1,
    children: [],
  });
  const withChildren = (parent: CategoryView, names: string[]): CategoryView => ({
    ...parent,
    children: names.map((name) => make(name, parent.kind, null, parent.id)),
  });
  let tree: CategoryView[] = [
    withChildren(make("Moradia", "expense", "home"), ["Aluguel", "Condomínio"]),
    withChildren(make("Alimentação", "expense", "utensils"), ["Mercado", "Restaurantes"]),
    withChildren(make("Transporte", "expense", "car"), ["Combustível", "Transporte público"]),
    make("Lazer", "expense", "party-popper"),
    make("Outros", "expense", "ellipsis"),
    make("Salário", "income", "briefcase"),
    make("Extra", "income", "sparkles"),
    make("Reembolso", "income", "rotate-ccw"),
  ];

  const all = () => tree.flatMap((c) => [c, ...c.children]);
  const find = (id: string) => all().find((c) => c.id === id);
  const siblings = (parentId: string | null, kind: CategoryKind) =>
    parentId === null ? tree.filter((c) => c.kind === kind) : (find(parentId)?.children ?? []);
  const nameTaken = (parentId: string | null, kind: CategoryKind, name: string, except?: string) =>
    siblings(parentId, kind).some(
      (c) => c.id !== except && c.name.localeCompare(name, "pt-BR", { sensitivity: "base" }) === 0,
    );
  const replace = (updated: CategoryView) => {
    tree = tree.map((c) =>
      c.id === updated.id
        ? updated
        : { ...c, children: c.children.map((k) => (k.id === updated.id ? updated : k)) },
    );
  };
  const copy = (c: CategoryView): CategoryView => ({ ...c, children: c.children.map(copy) });

  return {
    mock: true,
    async list() {
      return { ok: true, value: tree.map(copy) };
    },
    async create(input) {
      const name = input.name.trim();
      let kind = input.kind;
      let parentId: string | null = null;
      if (input.parentId) {
        const parent = find(input.parentId);
        if (!parent) return { ok: false, message: mockTexts.notFound };
        if (parent.parentId !== null || (kind && kind !== parent.kind)) {
          return { ok: false, message: mockTexts.invalidParent };
        }
        kind = parent.kind;
        parentId = parent.id;
      }
      if (!kind) return { ok: false, message: mockTexts.noKind };
      if (nameTaken(parentId, kind, name)) return { ok: false, message: mockTexts.nameTaken };
      const created: CategoryView = {
        ...make(name, kind, input.icon ?? null, parentId),
        systemKey: null,
        color: input.color ?? null,
      };
      if (parentId === null) tree = [...tree, created];
      else {
        const parent = find(parentId);
        if (parent) replace({ ...parent, children: [...parent.children, created] });
      }
      return { ok: true, value: copy(created) };
    },
    async update(id, changes) {
      const current = find(id);
      if (!current) return { ok: false, message: mockTexts.notFound };
      if (current.version !== changes.version) {
        return { ok: false, message: mockTexts.versionConflict };
      }
      const name = changes.name?.trim();
      if (name !== undefined && nameTaken(current.parentId, current.kind, name, id)) {
        return { ok: false, message: mockTexts.nameTaken };
      }
      const updated: CategoryView = {
        ...current,
        ...(name === undefined ? {} : { name }),
        ...(changes.icon === undefined ? {} : { icon: changes.icon }),
        ...(changes.color === undefined ? {} : { color: changes.color }),
        ...(changes.hidden === undefined ? {} : { hidden: changes.hidden }),
        version: current.version + 1,
      };
      replace(updated);
      return { ok: true, value: copy(updated) };
    },
  };
}

export function categoriesClient(): CategoriesClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpCategoriesClient : createMockCategoriesClient();
}
