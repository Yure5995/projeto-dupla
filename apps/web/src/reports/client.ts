// Cliente dos relatórios do mês (M3-25, `GET /v1/reports/:month`, do M3-24). Fala com a API pelo
// próprio endereço (/api/*). Em produção é sempre a API, como no login (#123). Fora dela, sem
// NEXT_PUBLIC_AUTH_API=1, usa um mock com dados de exemplo, calculado pelo motor (M3-23).
import { monthlyReport } from "@rumo/motor";
import type { ReportLine } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import {
  call,
  httpEntriesClient,
  type CategoryOption,
  type Result,
  type TagOption,
} from "../entries/client";
import { addMonths } from "../entries/money";

/** Filtros dos relatórios (RF-REL-06). Lista vazia é "sem esse filtro". */
export interface ReportFilters {
  accountIds: string[];
  cardIds: string[];
  categoryIds: string[];
  tagIds: string[];
}

export const noFilters: ReportFilters = {
  accountIds: [],
  cardIds: [],
  categoryIds: [],
  tagIds: [],
};

/** Categoria como a API manda: `null` nos dois é o gasto sem categoria. */
export interface CategoryRef {
  categoryId: string | null;
  name: string | null;
}

export interface MonthTotalsView {
  month: string;
  /** Centavos, positivo. */
  income: number;
  /** Centavos, positivo. */
  expense: number;
  /** Entra menos sai. Negativo quando o mês fecha no vermelho. */
  surplus: number;
}

/** O formato do `GET /v1/reports/:month` (M3-24). */
export interface ReportView {
  month: string;
  filters: ReportFilters;
  /** Do maior para o menor; `share` em pontos-base, as partes somam 10.000 (RF-REL-01). */
  byCategory: {
    total: number;
    categories: (CategoryRef & { amount: number; share: number })[];
  };
  /** Os 12 meses que terminam no mês, do mais antigo para o mais novo (RF-REL-02). */
  last12Months: MonthTotalsView[];
  /** O mês contra a média dos anteriores (RF-REL-03). */
  comparison: {
    monthsUsed: number;
    categories: (CategoryRef & {
      current: number;
      average: number;
      difference: number;
      /** Pontos-base com sinal; `null` quando a média é zero (categoria nova no mês). */
      change: number | null;
    })[];
  };
  /** Maiores gastos do mês, por lançamento inteiro (RF-REL-04). */
  biggest: {
    entryId: string;
    date: string;
    description: string | null;
    amount: number;
    categories: CategoryRef[];
  }[];
}

/** Conta ou cartão do filtro. Os arquivados também valem: o relatório olha o passado (RF-CTA-05). */
export interface MoneyPlaceOption {
  id: string;
  name: string;
  archived?: boolean;
}

/** O que a pessoa pode escolher nos filtros. */
export interface FilterOptions {
  accounts: MoneyPlaceOption[];
  cards: MoneyPlaceOption[];
  categories: CategoryOption[];
  tags: TagOption[];
}

export interface ReportsClient {
  readonly mock: boolean;
  get(month: string, filters: ReportFilters): Promise<Result<ReportView>>;
  options(): Promise<Result<FilterOptions>>;
}

/** `?accountId=a&accountId=b&tagId=c`: cada id repete a chave, como a API espera. */
export function reportQuery(filters: ReportFilters): string {
  const query = new URLSearchParams();
  for (const id of filters.accountIds) query.append("accountId", id);
  for (const id of filters.cardIds) query.append("cardId", id);
  for (const id of filters.categoryIds) query.append("categoryId", id);
  for (const id of filters.tagIds) query.append("tagId", id);
  const text = query.toString();
  return text ? `?${text}` : "";
}

const place = ({ id, name, archived }: MoneyPlaceOption): MoneyPlaceOption => ({
  id,
  name,
  archived: archived === true,
});

export const httpReportsClient: ReportsClient = {
  mock: false,
  get: (month, filters) =>
    call<ReportView>("GET", `/reports/${encodeURIComponent(month)}${reportQuery(filters)}`),
  async options() {
    const [accounts, cards, categories, tags] = await Promise.all([
      call<{ items: MoneyPlaceOption[] }>("GET", "/accounts?includeArchived=true"),
      call<{ items: MoneyPlaceOption[] }>("GET", "/cards?includeArchived=true"),
      httpEntriesClient.categories(),
      httpEntriesClient.tags(),
    ]);
    if (!accounts.ok) return accounts;
    if (!cards.ok) return cards;
    if (!categories.ok) return categories;
    if (!tags.ok) return tags;
    return {
      ok: true,
      value: {
        accounts: accounts.value.items.map(place),
        cards: cards.value.items.map(place),
        categories: categories.value,
        tags: tags.value,
      },
    };
  },
};

interface MockEntry {
  id: string;
  kind: "income" | "expense";
  date: string;
  amount: number;
  description: string;
  /** Conta ou cartão onde o dinheiro mexeu. */
  placeId: string;
  categoryId: string | null;
  tagIds: string[];
}

/**
 * Mock com 12 meses de exemplo terminando no mês de `today`: salário, aluguel, mercado no cartão
 * (com a tag "casa"), transporte e lazer. O mês de agora gasta mais no mercado, para a comparação
 * mostrar a diferença. Os filtros seguem as regras da API: conta e cartão valem juntos, a categoria
 * principal leva as subcategorias e, com filtro de categoria, o gasto sem categoria sai.
 */
export function createMockReportsClient(today: string): ReportsClient {
  const current = today.slice(0, 7);
  const leaf = (id: string, name: string, kind: "expense" | "income"): CategoryOption => ({
    id,
    name,
    kind,
    hidden: false,
    children: [],
  });
  const options: FilterOptions = {
    accounts: [
      { id: "conta-1", name: "Conta corrente" },
      { id: "conta-2", name: "Carteira digital" },
      { id: "conta-3", name: "Conta antiga", archived: true },
    ],
    cards: [
      { id: "cartao-1", name: "Cartão Roxo" },
      { id: "cartao-2", name: "Cartão antigo", archived: true },
    ],
    categories: [
      {
        ...leaf("cat-alimentacao", "Alimentação", "expense"),
        children: [leaf("cat-mercado", "Mercado", "expense")],
      },
      leaf("cat-moradia", "Moradia", "expense"),
      leaf("cat-transporte", "Transporte", "expense"),
      leaf("cat-lazer", "Lazer", "expense"),
      leaf("cat-salario", "Salário", "income"),
    ],
    tags: [
      { id: "tag-casa", name: "casa" },
      { id: "tag-viagem", name: "viagem" },
    ],
  };
  const parentOf = new Map<string, string>();
  const names = new Map<string, string>();
  for (const category of options.categories) {
    names.set(category.id, category.name);
    for (const child of category.children) {
      parentOf.set(child.id, category.id);
      names.set(child.id, child.name);
    }
  }
  const principal = (id: string | null) => (id === null ? null : (parentOf.get(id) ?? id));

  const entries: MockEntry[] = [];
  for (let back = 11; back >= 0; back--) {
    const month = addMonths(current, -back);
    const add = (entry: Omit<MockEntry, "id" | "date"> & { day: number }) => {
      const { day, ...rest } = entry;
      entries.push({
        ...rest,
        id: `${month}-${entries.length}`,
        date: `${month}-${String(day).padStart(2, "0")}`,
      });
    };
    add({
      kind: "income",
      day: 5,
      amount: 520_000,
      description: "Salário",
      placeId: "conta-1",
      categoryId: "cat-salario",
      tagIds: [],
    });
    add({
      kind: "expense",
      day: 10,
      amount: 160_000,
      description: "Aluguel",
      placeId: "conta-1",
      categoryId: "cat-moradia",
      tagIds: ["tag-casa"],
    });
    add({
      kind: "expense",
      day: 1,
      amount: back === 0 ? 98_000 : 62_000 + (back % 3) * 4_000,
      description: "Mercado do mês",
      placeId: "cartao-1",
      categoryId: "cat-mercado",
      tagIds: ["tag-casa"],
    });
    add({
      kind: "expense",
      day: 3,
      amount: 18_000 + (back % 2) * 2_000,
      description: "Transporte",
      placeId: "conta-2",
      categoryId: "cat-transporte",
      tagIds: [],
    });
    if (back % 4 === 0) {
      add({
        kind: "expense",
        day: 2,
        amount: 45_000,
        description: "Passagem de ônibus para a praia",
        placeId: "cartao-1",
        categoryId: "cat-lazer",
        tagIds: ["tag-viagem"],
      });
    }
    if (back === 0) {
      add({
        kind: "expense",
        day: 2,
        amount: 7_500,
        description: "Presente",
        placeId: "conta-2",
        categoryId: null,
        tagIds: [],
      });
    }
  }
  const trackingSince = civilDateSchema.parse(entries[0]!.date);

  const passes = (entry: MockEntry, filters: ReportFilters): boolean => {
    const places = [...filters.accountIds, ...filters.cardIds];
    if (places.length > 0 && !places.includes(entry.placeId)) return false;
    if (filters.categoryIds.length > 0) {
      if (entry.categoryId === null) return false;
      const own = [entry.categoryId, principal(entry.categoryId)];
      if (!own.some((id) => id !== null && filters.categoryIds.includes(id))) return false;
    }
    if (filters.tagIds.length > 0 && !entry.tagIds.some((id) => filters.tagIds.includes(id)))
      return false;
    return true;
  };

  const ref = (categoryId: string | null) => ({
    categoryId,
    name: categoryId === null ? null : (names.get(categoryId) ?? null),
  });

  return {
    mock: true,
    async get(month, filters) {
      const kept = entries.filter((entry) => passes(entry, filters));
      const lines: ReportLine[] = kept.map((entry) => ({
        entryId: entry.id,
        kind: entry.kind,
        date: civilDateSchema.parse(entry.date),
        amount: moneyCentsSchema.parse(entry.amount),
        categoryId: principal(entry.categoryId),
      }));
      const report = monthlyReport(lines, month, { trackingSince });
      const description = new Map(kept.map((entry) => [entry.id, entry.description]));
      return {
        ok: true,
        value: {
          month,
          filters,
          byCategory: {
            total: report.byCategory.total,
            categories: report.byCategory.categories.map((c) => ({
              ...ref(c.categoryId),
              amount: c.amount,
              share: c.share,
            })),
          },
          last12Months: report.last12Months,
          comparison: {
            monthsUsed: report.comparison.monthsUsed,
            categories: report.comparison.categories.map((c) => ({ ...c, ...ref(c.categoryId) })),
          },
          biggest: report.biggest.map((b) => ({
            entryId: b.entryId,
            date: b.date,
            description: description.get(b.entryId) ?? null,
            amount: b.amount,
            categories: b.categoryIds.map(ref),
          })),
        },
      };
    },
    async options() {
      return { ok: true, value: options };
    },
  };
}

export function reportsClient(today: string): ReportsClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpReportsClient : createMockReportsClient(today);
}
