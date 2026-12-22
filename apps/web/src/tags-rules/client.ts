// Cliente da tela de tags e regras (M3-31): `GET/PATCH/DELETE /v1/tags` (M3-19) e
// `GET/PATCH/DELETE /v1/category-rules` (M3-17). Mesmo jeito dos outros clientes da web: em produção é
// sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
// Os formatos e as regras de texto vêm de `packages/tipos`, os mesmos da API (RNF-API-07).
import { RulePattern, tagKey, tagName } from "@rumo/tipos";
import type {
  RuleListView,
  RuleView,
  TagListView,
  TagView,
  UpdateRuleInput,
  UpdateTagInput,
} from "@rumo/tipos";
import { createMockCategoriesClient } from "../categories/client";
import { call, type Result } from "../entries/client";

export interface TagsRulesClient {
  readonly mock: boolean;
  tags(): Promise<Result<TagView[]>>;
  renameTag(id: string, version: number, name: string): Promise<Result<TagView>>;
  removeTag(id: string): Promise<Result<null>>;
  rules(): Promise<Result<RuleView[]>>;
  updateRule(id: string, changes: UpdateRuleInput): Promise<Result<RuleView>>;
  removeRule(id: string): Promise<Result<null>>;
}

export const httpTagsRulesClient: TagsRulesClient = {
  mock: false,
  async tags() {
    const result = await call<TagListView>("GET", "/tags");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  renameTag: (id, version, name) =>
    call<TagView>("PATCH", `/tags/${id}`, { version, name } satisfies UpdateTagInput),
  removeTag: (id) => call<null>("DELETE", `/tags/${id}`),
  async rules() {
    const result = await call<RuleListView>("GET", "/category-rules");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  updateRule: (id, changes) => call<RuleView>("PATCH", `/category-rules/${id}`, changes),
  removeRule: (id) => call<null>("DELETE", `/category-rules/${id}`),
};

// Mesmas mensagens da API (tags.texts.ts e category-rules.texts.ts).
const mockTexts = {
  tagNotFound: "Não encontramos essa tag.",
  tagTaken: "Já existe uma tag com esse nome.",
  tagConflict: "Essa tag mudou em outro aparelho. Recarregue e tente de novo.",
  ruleNotFound: "Não encontramos essa regra.",
  ruleExists: "Já existe uma regra com esse texto. Mude a categoria dela em vez de criar outra.",
  ruleConflict: "Essa regra mudou enquanto você editava. Atualize e tente de novo.",
};

/**
 * Mock em memória. As regras apontam para as categorias do mock de categorias (mesmos ids, porque o
 * mock delas sempre nasce igual). Some ao recarregar a página.
 */
export async function createMockTagsRulesClient(): Promise<TagsRulesClient> {
  const categories = await createMockCategoriesClient().list();
  const all = categories.ok ? categories.value.flatMap((c) => [c, ...c.children]) : [];
  const idOf = (name: string) => all.find((c) => c.name === name)?.id ?? "";

  let tags: TagView[] = [
    { id: "tag-1", name: "Reforma", entryCount: 4, version: 1 },
    { id: "tag-2", name: "Viagem praia", entryCount: 2, version: 1 },
    { id: "tag-3", name: "Presentes", entryCount: 0, version: 1 },
  ];
  const dates = { createdAt: "2026-12-01T12:00:00.000Z", updatedAt: "2026-12-01T12:00:00.000Z" };
  let rules: RuleView[] = [
    { id: "rule-1", pattern: "ifood", categoryId: idOf("Restaurantes"), version: 1, ...dates },
    { id: "rule-2", pattern: "posto", categoryId: idOf("Combustível"), version: 1, ...dates },
    { id: "rule-3", pattern: "salario", categoryId: idOf("Salário"), version: 1, ...dates },
  ];
  const byName = (a: TagView, b: TagView) => tagKey(a.name).localeCompare(tagKey(b.name));
  const byPattern = (a: RuleView, b: RuleView) => a.pattern.localeCompare(b.pattern);

  return {
    mock: true,
    async tags() {
      return { ok: true, value: [...tags].sort(byName).map((t) => ({ ...t })) };
    },
    async renameTag(id, version, name) {
      const current = tags.find((t) => t.id === id);
      if (!current) return { ok: false, message: mockTexts.tagNotFound };
      if (current.version !== version) return { ok: false, message: mockTexts.tagConflict };
      const clean = tagName(name);
      if (tags.some((t) => t.id !== id && tagKey(t.name) === tagKey(clean))) {
        return { ok: false, message: mockTexts.tagTaken };
      }
      const updated = { ...current, name: clean, version: current.version + 1 };
      tags = tags.map((t) => (t.id === id ? updated : t));
      return { ok: true, value: { ...updated } };
    },
    async removeTag(id) {
      if (!tags.some((t) => t.id === id)) return { ok: false, message: mockTexts.tagNotFound };
      tags = tags.filter((t) => t.id !== id);
      return { ok: true, value: null };
    },
    async rules() {
      return { ok: true, value: [...rules].sort(byPattern).map((r) => ({ ...r })) };
    },
    async updateRule(id, changes) {
      const current = rules.find((r) => r.id === id);
      if (!current) return { ok: false, message: mockTexts.ruleNotFound };
      if (current.version !== changes.version) {
        return { ok: false, message: mockTexts.ruleConflict };
      }
      const checked = RulePattern.safeParse(changes.pattern ?? current.pattern);
      if (!checked.success) return { ok: false, message: checked.error.issues[0]!.message };
      const pattern = checked.data;
      if (rules.some((r) => r.id !== id && r.pattern === pattern)) {
        return { ok: false, message: mockTexts.ruleExists };
      }
      const updated: RuleView = {
        ...current,
        pattern,
        categoryId: changes.categoryId ?? current.categoryId,
        version: current.version + 1,
      };
      rules = rules.map((r) => (r.id === id ? updated : r));
      return { ok: true, value: { ...updated } };
    },
    async removeRule(id) {
      if (!rules.some((r) => r.id === id)) return { ok: false, message: mockTexts.ruleNotFound };
      rules = rules.filter((r) => r.id !== id);
      return { ok: true, value: null };
    },
  };
}

export async function tagsRulesClient(): Promise<TagsRulesClient> {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpTagsRulesClient : createMockTagsRulesClient();
}
