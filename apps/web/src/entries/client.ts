import { storeKey } from "@rumo/tipos";
import type { EntryItemView, EntryStoreView } from "@rumo/tipos";
import { fetchWithSession } from "../auth/session-fetch";

// Cliente dos lançamentos (M2-05, `GET/POST/PATCH/DELETE /v1/entries`, contas e categorias).
// Mesmo jeito dos cartões do Oman: com NEXT_PUBLIC_AUTH_API=1 a web usa a API de verdade pelo próprio
// endereço (/api/*, que o Next repassa para a API a partir do M0-09); a sessão vai no cookie.
// Em produção é sempre a API, como no login (#123): uma variável faltando na Vercel não pode mostrar
// dados de exemplo. Fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.

import { entriesCopy } from "./copy";

export type EntryKind = "expense" | "income" | "transfer" | "adjustment" | "opening";

export interface EntryView {
  id: string;
  kind: EntryKind;
  date: string;
  /** Centavos, positivo. O tipo diz se entrou ou saiu. */
  amount: number;
  /** Movimentos com o sinal que a API grava (ajuste e saldo inicial podem ser negativos). */
  movements?: { accountId: string; amount: number }[];
  accountId: string;
  toAccountId: string | null;
  recurrenceId: string | null;
  /** Parcela da compra no cartão. Podem faltar: a API publicada antes da web ainda não manda. */
  installmentNumber?: number | null;
  installmentCount?: number | null;
  /** A primeira linha da divisão (a única, quando não está dividido). */
  categoryId: string | null;
  /** Categorias com o valor de cada uma, que somam `amount` (RF-LAN-10). Vazia sem categoria. */
  categories: CategoryLine[];
  tagIds: string[];
  /** Loja e itens da compra (#441). Podem faltar: a API publicada antes da web ainda não manda. */
  store?: EntryStoreView | null;
  items?: EntryItemView[];
  description: string | null;
  paid: boolean;
  dueOn: string | null;
  deleted: boolean;
  version: number;
}

/**
 * Centavos com sinal, como a pessoa lê: gasto subtrai; ajuste e saldo inicial seguem o movimento da conta
 * (podem ser negativos). Transferência fica sem sinal, porque sai de uma conta e entra em outra.
 */
export function signedCents(entry: EntryView): number {
  if (entry.kind === "expense") return -entry.amount;
  if (entry.kind === "adjustment" || entry.kind === "opening")
    return entry.movements?.[0]?.amount ?? entry.amount;
  return entry.amount;
}

export interface CategoryLine {
  categoryId: string;
  amount: number;
}

export interface TagOption {
  id: string;
  name: string;
}

export interface AccountOption {
  id: string;
  name: string;
}

export interface CategoryOption {
  id: string;
  name: string;
  kind: "expense" | "income";
  hidden: boolean;
  children: CategoryOption[];
}

export interface NewEntry {
  kind: "expense" | "income";
  amount: number;
  date: string;
  accountId: string;
  categoryId?: string;
  /** Divisão em várias categorias, no lugar de `categoryId`. */
  categories?: CategoryLine[];
  tagIds?: string[];
  /** Loja e itens da compra (#441), só em gasto. */
  storeName?: string;
  items?: EntryItemView[];
  description?: string;
  paid: boolean;
  dueOn?: string;
}

/** Só os campos que mudaram, mais a versão. `null` limpa o campo. */
export interface NewTransfer {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
}

export interface EntryChanges {
  version: number;
  amount?: number;
  date?: string;
  accountId?: string;
  categoryId?: string | null;
  categories?: CategoryLine[];
  /** Troca todas as tags; `[]` tira todas. */
  tagIds?: string[];
  /** `null` tira a loja. */
  storeName?: string | null;
  /** Troca todos os itens; `[]` tira todos. */
  items?: EntryItemView[];
  description?: string | null;
  paid?: boolean;
  dueOn?: string | null;
}

export interface EntryPage {
  items: EntryView[];
  nextCursor: string | null;
}

/**
 * Busca (M3-26, RF-BUS-01): texto (descrição ou categoria) ou faixa de valor em centavos. Vale para todos
 * os meses.
 */
export interface EntrySearch {
  q?: string;
  amountMin?: number;
  amountMax?: number;
}

export type Result<T> = { ok: true; value: T } | { ok: false; message: string };

/** O arquivo para baixar (RF-LAN-12): o conteúdo e o nome que a API deu. */
export interface CsvFile {
  blob: Blob;
  fileName: string;
}

export interface EntriesClient {
  readonly mock: boolean;
  /** Com `tagId`, só os lançamentos com essa tag. */
  list(from: string, to: string, cursor?: string, tagId?: string): Promise<Result<EntryPage>>;
  /** Busca em todos os meses (RF-BUS-01), do mais novo para o mais antigo. Soma com a tag. */
  search(search: EntrySearch, cursor?: string, tagId?: string): Promise<Result<EntryPage>>;
  accounts(): Promise<Result<AccountOption[]>>;
  /** Cartões, com os arquivados: `/accounts` não traz cartão, e a compra antiga precisa do nome. */
  cards(): Promise<Result<AccountOption[]>>;
  categories(): Promise<Result<CategoryOption[]>>;
  tags(): Promise<Result<TagOption[]>>;
  createTag(name: string): Promise<Result<TagOption>>;
  create(input: NewEntry): Promise<Result<EntryView>>;
  transfer(input: NewTransfer): Promise<Result<EntryView>>;
  update(id: string, changes: EntryChanges): Promise<Result<EntryView>>;
  remove(id: string): Promise<Result<null>>;
  restore(id: string): Promise<Result<EntryView>>;
  /** CSV dos lançamentos de `from` a `to`, para abrir na planilha (M3-20). */
  exportCsv(from: string, to: string): Promise<Result<CsvFile>>;
}

const unexpected = "Não deu para falar com o servidor. Tente de novo em instantes.";

export async function call<T>(
  method: string,
  path: string,
  body?: unknown,
  { quiet = false } = {},
): Promise<Result<T>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1${path}`, {
      method,
      credentials: "include",
      headers: {
        // Contra CSRF: sem este cabeçalho a API responde 403.
        "X-Requested-With": "rumo",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? null : JSON.stringify(body),
      quiet,
    });
  } catch {
    return { ok: false, message: unexpected };
  }
  if (response.status === 204) return { ok: true, value: null as T };
  const data = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const message = (data as { message?: unknown } | null)?.message;
    return { ok: false, message: typeof message === "string" ? message : unexpected };
  }
  return { ok: true, value: data as T };
}

/** Nome do arquivo no `Content-Disposition`; sem ele, um nome com a data de hoje. */
export function fileNameFrom(disposition: string | null, today: string): string {
  const match = /filename="([^"]+)"/.exec(disposition ?? "");
  return match?.[1] ?? `rumo-lancamentos-${today}.csv`;
}

// O arquivo vem por `fetch`, e não por um link direto: assim um erro (sessão vencida, período grande
// demais) aparece na tela com a frase da API, em vez de abrir uma página com o JSON do erro.
async function downloadCsv(path: string): Promise<Result<CsvFile>> {
  let response: Response;
  try {
    response = await fetchWithSession(`/api/v1${path}`, { credentials: "include" });
  } catch {
    return { ok: false, message: unexpected };
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { message?: unknown } | null;
    return { ok: false, message: typeof data?.message === "string" ? data.message : unexpected };
  }
  const today = new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    value: {
      blob: await response.blob(),
      fileName: fileNameFrom(response.headers.get("Content-Disposition"), today),
    },
  };
}

export const httpEntriesClient: EntriesClient = {
  mock: false,
  list(from, to, cursor, tagId) {
    const query = new URLSearchParams({
      from,
      to,
      limit: "50",
      ...(cursor ? { cursor } : {}),
      ...(tagId ? { tagId } : {}),
    });
    return call<EntryPage>("GET", `/entries?${query}`);
  },
  search({ q, amountMin, amountMax }, cursor, tagId) {
    const query = new URLSearchParams({
      limit: "50",
      ...(q ? { q } : {}),
      ...(amountMin !== undefined ? { amountMin: String(amountMin) } : {}),
      ...(amountMax !== undefined ? { amountMax: String(amountMax) } : {}),
      ...(cursor ? { cursor } : {}),
      ...(tagId ? { tagId } : {}),
    });
    return call<EntryPage>("GET", `/entries?${query}`);
  },
  async accounts() {
    const result = await call<{ items: AccountOption[] }>("GET", "/accounts");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  async cards() {
    const result = await call<{ items: AccountOption[] }>("GET", "/cards?includeArchived=true");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  async categories() {
    const result = await call<{ items: CategoryOption[] }>("GET", "/categories");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  async tags() {
    const result = await call<{ items: TagOption[] }>("GET", "/tags");
    return result.ok ? { ok: true, value: result.value.items } : result;
  },
  createTag: (name) => call<TagOption>("POST", "/tags", { name }),
  create: (input) => call<EntryView>("POST", "/entries", input),
  transfer: (input) => call<EntryView>("POST", "/transfers", input),
  update: (id, changes) => call<EntryView>("PATCH", `/entries/${id}`, changes),
  remove: (id) => call<null>("DELETE", `/entries/${id}`),
  restore: (id) => call<EntryView>("POST", `/entries/${id}/restore`),
  exportCsv(from, to) {
    return downloadCsv(`/entries/export?${new URLSearchParams({ from, to })}`);
  },
};

/** Centavos → "1234,56", para o CSV da prévia. */
const centsText = (cents: number) =>
  `${Math.trunc(cents / 100)},${String(cents % 100).padStart(2, "0")}`;

/** Mock em memória, com contas, categorias e alguns lançamentos do mês de `today`. */
export function createMockEntriesClient(today: string): EntriesClient {
  const month = today.slice(0, 7);
  const accounts: AccountOption[] = [
    { id: "conta-1", name: "Conta corrente" },
    { id: "conta-2", name: "Carteira digital" },
  ];
  const leaf = (id: string, name: string, kind: "expense" | "income"): CategoryOption => ({
    id,
    name,
    kind,
    hidden: false,
    children: [],
  });
  const categories: CategoryOption[] = [
    {
      ...leaf("cat-alimentacao", "Alimentação", "expense"),
      children: [leaf("cat-mercado", "Mercado", "expense")],
    },
    leaf("cat-transporte", "Transporte", "expense"),
    leaf("cat-moradia", "Moradia", "expense"),
    leaf("cat-salario", "Salário", "income"),
  ];
  let tags: TagOption[] = [{ id: "tag-casa", name: "casa" }];
  let next = 1;
  const stores: EntryStoreView[] = [];
  /** Como na API: a loja com o mesmo nome (sem contar acento e maiúscula) é a mesma. */
  const storeFor = (name: string | null | undefined): EntryStoreView | null => {
    if (!name) return null;
    const existing = stores.find((store) => storeKey(store.name) === storeKey(name));
    if (existing) return existing;
    const store = { id: `store-${next++}`, name: name.trim().replace(/\s+/g, " ") };
    stores.push(store);
    return store;
  };
  const oneLine = (categoryId: string | null, amount: number): CategoryLine[] =>
    categoryId ? [{ categoryId, amount }] : [];
  const make = ({
    categories: lines,
    tagIds,
    ...input
  }: Omit<EntryView, "id" | "deleted" | "version" | "toAccountId" | "categories" | "tagIds"> & {
    categories?: CategoryLine[] | undefined;
    tagIds?: string[] | undefined;
  }) =>
    ({
      ...input,
      categoryId: lines?.[0]?.categoryId ?? input.categoryId,
      categories: lines ?? oneLine(input.categoryId, input.amount),
      tagIds: tagIds ?? [],
      id: `mock-${next++}`,
      toAccountId: null,
      deleted: false,
      version: 1,
    }) as EntryView;
  let entries: EntryView[] = [
    make({
      kind: "income",
      date: `${month}-05`,
      amount: 320_000,
      accountId: "conta-1",
      recurrenceId: null,
      categoryId: "cat-salario",
      description: "Salário",
      paid: true,
      dueOn: null,
    }),
    make({
      kind: "expense",
      date: `${month}-06`,
      amount: 18_240,
      accountId: "conta-1",
      recurrenceId: null,
      categoryId: "cat-mercado",
      description: null,
      paid: true,
      dueOn: null,
    }),
    // Saldo inicial negativo: o mock mostra o sinal de menos, como a API (M2-23).
    make({
      kind: "opening",
      date: `${month}-01`,
      amount: 50_000,
      accountId: "conta-1",
      movements: [{ accountId: "conta-1", amount: -50_000 }],
      recurrenceId: null,
      categoryId: null,
      description: "Saldo inicial da conta",
      paid: true,
      dueOn: null,
    }),
    make({
      kind: "expense",
      date: `${month}-10`,
      amount: 120_000,
      accountId: "conta-1",
      recurrenceId: "rec-aluguel",
      categoryId: "cat-moradia",
      tagIds: ["tag-casa"],
      description: "Aluguel",
      paid: false,
      dueOn: `${month}-10`,
    }),
  ];
  const sorted = (items: EntryView[]) =>
    [...items].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const find = (id: string) => entries.find((entry) => entry.id === id);
  const replace = (entry: EntryView) => {
    entries = entries.map((item) => (item.id === entry.id ? entry : item));
    return entry;
  };
  const conflict = "Esse lançamento mudou em outro aparelho. Recarregue e tente de novo.";

  return {
    mock: true,
    async list(from, to, _cursor, tagId) {
      const items = entries.filter(
        (e) => !e.deleted && e.date >= from && e.date <= to && (!tagId || e.tagIds.includes(tagId)),
      );
      return { ok: true, value: { items: sorted(items), nextCursor: null } };
    },
    async search({ q, amountMin = 1, amountMax = Number.MAX_SAFE_INTEGER }, _cursor, tagId) {
      // Como na API: descrição ou categoria (ou a mãe), sem diferença de maiúscula, e o valor na faixa.
      const parentOf = new Map(
        categories.flatMap((parent) => parent.children.map((child) => [child.id, parent.name])),
      );
      const names = new Map(
        categories.flatMap((c) => [c, ...c.children]).map((c) => [c.id, c.name] as const),
      );
      const needle = q?.toLocaleLowerCase("pt-BR");
      const has = (text: string | null | undefined) =>
        !!text && text.toLocaleLowerCase("pt-BR").includes(needle!);
      const items = entries.filter(
        (e) =>
          !e.deleted &&
          (!tagId || e.tagIds.includes(tagId)) &&
          e.amount >= amountMin &&
          e.amount <= amountMax &&
          (!needle ||
            has(e.description) ||
            e.categories.some(
              (line) => has(names.get(line.categoryId)) || has(parentOf.get(line.categoryId)),
            )),
      );
      return { ok: true, value: { items: sorted(items), nextCursor: null } };
    },
    async accounts() {
      return { ok: true, value: accounts };
    },
    async cards() {
      return { ok: true, value: [] };
    },
    async categories() {
      return { ok: true, value: categories };
    },
    async tags() {
      return { ok: true, value: tags };
    },
    async createTag(name) {
      const tag = { id: `tag-${next++}`, name: name.trim().replace(/\s+/g, " ") };
      tags = [...tags, tag];
      return { ok: true, value: tag };
    },
    async create(input) {
      const entry = make({
        kind: input.kind,
        date: input.date,
        amount: input.amount,
        accountId: input.accountId,
        recurrenceId: null,
        categoryId: input.categoryId ?? null,
        categories: input.categories,
        tagIds: input.tagIds,
        store: storeFor(input.storeName),
        items: input.items ?? [],
        description: input.description ?? null,
        paid: input.paid,
        dueOn: input.dueOn ?? null,
      });
      entries = [...entries, entry];
      return { ok: true, value: entry };
    },
    async transfer(input) {
      const entry = make({
        kind: "transfer",
        date: input.date,
        amount: input.amount,
        accountId: input.fromAccountId,
        recurrenceId: null,
        categoryId: null,
        description: null,
        paid: true,
        dueOn: null,
      });
      entry.toAccountId = input.toAccountId;
      entries = [...entries, entry];
      return { ok: true, value: entry };
    },
    async update(id, { version, storeName, ...changes }) {
      const current = find(id);
      if (!current || current.deleted)
        return { ok: false, message: "Não encontramos esse lançamento." };
      if (current.version !== version) return { ok: false, message: conflict };
      const defined = Object.fromEntries(
        Object.entries(changes).filter(([, value]) => value !== undefined),
      );
      const updated: EntryView = { ...current, ...defined, version: version + 1 };
      if (storeName !== undefined) updated.store = storeFor(storeName);
      if (changes.categories) updated.categoryId = changes.categories[0]?.categoryId ?? null;
      else if (changes.categoryId !== undefined || current.categories.length < 2)
        updated.categories = oneLine(updated.categoryId, updated.amount);
      return { ok: true, value: replace(updated) };
    },
    async remove(id) {
      const current = find(id);
      if (current) replace({ ...current, deleted: true, version: current.version + 1 });
      return { ok: true, value: null };
    },
    async restore(id) {
      const current = find(id);
      if (!current) return { ok: false, message: "Não encontramos esse lançamento." };
      return {
        ok: true,
        value: replace({ ...current, deleted: false, version: current.version + 1 }),
      };
    },
    async exportCsv(from, to) {
      // Só para a prévia: o formato de verdade é o da API (`entries-export.ts`).
      const accountName = new Map(accounts.map((a) => [a.id, a.name]));
      const lines = entries
        .filter((e) => !e.deleted && e.date >= from && e.date <= to)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
        .map((e) =>
          [
            e.date.split("-").reverse().join("/"),
            entriesCopy.kinds[e.kind],
            `${e.kind === "expense" ? "-" : ""}${centsText(e.amount)}`,
            accountName.get(e.accountId) ?? "",
            e.description ?? "",
          ].join(";"),
        );
      const csv = `\uFEFF${["Data;Tipo;Valor;Conta;Descrição", ...lines].join("\r\n")}\r\n`;
      return {
        ok: true,
        value: {
          blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
          fileName: `rumo-lancamentos-${today}.csv`,
        },
      };
    },
  };
}

let browserMock: { date: string; client: EntriesClient } | undefined;

export function entriesClient(today: string): EntriesClient {
  if (process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1")
    return httpEntriesClient;
  if (typeof window === "undefined") return createMockEntriesClient(today);
  if (browserMock?.date !== today)
    browserMock = { date: today, client: createMockEntriesClient(today) };
  return browserMock.client;
}
