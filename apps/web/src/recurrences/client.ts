// Cliente das contas recorrentes (M2-18, `GET/POST/PATCH/DELETE /v1/recurrences` do M2-07). Mesmo jeito do
// cliente de lançamentos: fala com a API pelo próprio endereço (/api/*). Em produção é sempre a API; fora
// dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import {
  nthOccurrence,
  occurrencesBetween,
  splitRecurrence,
  subscriptionTotals,
} from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema, type RecurrenceRule } from "@rumo/tipos";
import {
  call,
  httpEntriesClient,
  type CategoryLine,
  type EntryChanges,
  type EntryPage,
  type EntryView,
  type Result,
} from "../entries/client";
import { addMonths, monthBounds } from "../entries/money";

export interface RecurrenceView {
  id: string;
  kind: "income" | "expense";
  /** Centavos, positivo. O tipo diz se entra ou sai. */
  amount: number;
  accountId: string;
  categoryId: string | null;
  description: string | null;
  isSubscription: boolean;
  frequency: "weekly" | "monthly" | "yearly";
  interval: number;
  startDate: string;
  endDate: string | null;
  count: number | null;
  /** Próxima data a partir de hoje, ou `null` se já acabou. */
  nextOccurrence: string | null;
  version: number;
}

export interface NewRecurrence {
  kind: "income" | "expense";
  amount: number;
  accountId: string;
  categoryId?: string;
  description?: string;
  /** Só para gasto (M3-27). */
  isSubscription?: boolean;
  frequency: "weekly" | "monthly" | "yearly";
  interval: number;
  startDate: string;
  endDate?: string;
  count?: number;
}

/** Uma assinatura com o quanto custa nos próximos 12 meses e por mês (M3-27, RF-ASS-01). */
export interface SubscriptionView extends RecurrenceView {
  yearlyAmount: number;
  monthlyAmount: number;
}

/** `GET /v1/recurrences/subscriptions`: o período (os próximos 12 meses), os totais e a lista. */
export interface SubscriptionList {
  from: string;
  to: string;
  monthlyTotal: number;
  yearlyTotal: number;
  items: SubscriptionView[];
}

/**
 * Possível assinatura nos lançamentos importados (M3-28, RF-ASS-02), para perguntar "é uma assinatura?".
 * Valor, descrição, conta e categoria são os da cobrança mais recente.
 */
export interface SubscriptionSuggestion {
  key: string;
  description: string;
  amount: number;
  frequency: "monthly" | "yearly";
  accountId: string;
  categoryId: string | null;
  /** Quantas cobranças iguais vieram nos extratos. */
  charges: number;
  lastDate: string;
  /** A próxima data esperada. "É assinatura" cria a conta recorrente a partir dela. */
  nextDate: string;
  /** Conta recorrente com a mesma descrição, sem a marca: "é" só marca ela. */
  recurrenceId: string | null;
}

/** O que dá para mudar em "só esta" e em "esta e as próximas". `null` limpa o campo. */
export interface TemplateChanges {
  amount?: number;
  accountId?: string;
  categoryId?: string | null;
  description?: string | null;
}

/** "Esta e as próximas": `from` tem que ser uma das datas da recorrência. */
export interface FutureChanges extends TemplateChanges {
  version: number;
  from: string;
}

export interface RecurrencesClient {
  readonly mock: boolean;
  list(): Promise<Result<RecurrenceView[]>>;
  create(input: NewRecurrence): Promise<Result<RecurrenceView>>;
  /** Os lançamentos já gerados, do começo deste mês até o fim do horizonte, do mais antigo ao mais novo. */
  entries(recurrenceId: string): Promise<Result<EntryView[]>>;
  /** "Só esta": muda um lançamento (`PATCH /v1/entries/:id`). */
  updateOne(entryId: string, changes: EntryChanges): Promise<Result<EntryView>>;
  /** Devolve a recorrência nova, que vale de `from` em diante. */
  updateFuture(id: string, changes: FutureChanges): Promise<Result<RecurrenceView>>;
  stop(id: string): Promise<Result<null>>;
  /** Assinaturas com o total por mês e por ano (M3-27). */
  subscriptions(): Promise<Result<SubscriptionList>>;
  /** Marca ou desmarca a assinatura, sem dividir a recorrência. */
  markSubscription(
    id: string,
    changes: { version: number; isSubscription: boolean },
  ): Promise<Result<RecurrenceView>>;
  /** Possíveis assinaturas nos lançamentos importados (M3-28). */
  suggestions(): Promise<Result<SubscriptionSuggestion[]>>;
  /** "É assinatura": devolve a conta recorrente criada ou marcada. */
  acceptSuggestion(key: string): Promise<Result<RecurrenceView>>;
  /** "Não é assinatura": não pergunta de novo. */
  dismissSuggestion(key: string): Promise<Result<null>>;
}

/** Quantos meses à frente a API deixa os lançamentos prontos (`HORIZON_MONTHS`). */
const HORIZON_MONTHS = 3;

/**
 * Ninguém pagou nem mexeu: é o critério da API para trocar o lançamento em "esta e as próximas".
 * Também garante que a data dele ainda é uma das datas da recorrência.
 */
export const isUntouched = (entry: EntryView) => !entry.paid && entry.version === 1;

function period(today: string): { from: string; to: string } {
  const month = today.slice(0, 7);
  return { from: `${month}-01`, to: monthBounds(addMonths(month, HORIZON_MONTHS)).to };
}

const byDate = (a: EntryView, b: EntryView) => a.date.localeCompare(b.date);
/** Lançamento sem divisão: uma linha só com a categoria e o valor todo (RF-LAN-10). */
const oneLine = (categoryId: string | null, amount: number): CategoryLine[] =>
  categoryId ? [{ categoryId, amount }] : [];

export function createHttpRecurrencesClient(today: string): RecurrencesClient {
  return {
    mock: false,
    async list() {
      const result = await call<{ items: RecurrenceView[] }>("GET", "/recurrences");
      return result.ok ? { ok: true, value: result.value.items } : result;
    },
    create: (input) => call<RecurrenceView>("POST", "/recurrences", input),
    async entries(recurrenceId) {
      // A API não filtra por recorrência: lê o período inteiro, página por página, e separa aqui.
      const found: EntryView[] = [];
      let cursor: string | null = null;
      do {
        const query = new URLSearchParams({ ...period(today), limit: "100" });
        if (cursor) query.set("cursor", cursor);
        const page: Result<EntryPage> = await call<EntryPage>("GET", `/entries?${query}`);
        if (!page.ok) return page;
        found.push(...page.value.items.filter((e) => e.recurrenceId === recurrenceId));
        cursor = page.value.nextCursor;
      } while (cursor);
      return { ok: true, value: found.sort(byDate) };
    },
    updateOne: (entryId, changes) => httpEntriesClient.update(entryId, changes),
    updateFuture: (id, changes) => call<RecurrenceView>("PATCH", `/recurrences/${id}`, changes),
    stop: (id) => call<null>("DELETE", `/recurrences/${id}`),
    subscriptions: () => call<SubscriptionList>("GET", "/recurrences/subscriptions"),
    markSubscription: (id, changes) =>
      call<RecurrenceView>("PATCH", `/recurrences/${id}/subscription`, changes),
    async suggestions() {
      const result = await call<{ items: SubscriptionSuggestion[] }>(
        "GET",
        "/recurrences/subscriptions/suggestions",
      );
      return result.ok ? { ok: true, value: result.value.items } : result;
    },
    acceptSuggestion: (key) =>
      call<RecurrenceView>("POST", "/recurrences/subscriptions/suggestions/accept", { key }),
    dismissSuggestion: (key) =>
      call<null>("POST", "/recurrences/subscriptions/suggestions/dismiss", { key }),
  };
}

// Mesmas mensagens da API (recurrences.texts.ts), para o mock se comportar igual.
const mockTexts = {
  notFound: "Não encontramos essa conta recorrente.",
  notAnOccurrence:
    "Essa data não é um dos dias desta conta recorrente. Escolha um dos lançamentos dela.",
  versionConflict: "Essa conta recorrente mudou em outro aparelho. Recarregue e tente de novo.",
  entryNotFound: "Não encontramos esse lançamento.",
  entryConflict: "Esse lançamento mudou em outro aparelho. Recarregue e tente de novo.",
  notAnExpense: "Só um gasto pode ser marcado como assinatura.",
  suggestionNotFound:
    "Não encontramos mais essa possível assinatura. Ela pode já ter sido respondida em outro aparelho.",
};

interface MockRecurrence {
  id: string;
  template: Required<Pick<RecurrenceView, "kind" | "amount" | "accountId">> &
    Pick<RecurrenceView, "categoryId" | "description">;
  rule: RecurrenceRule;
  isSubscription: boolean;
  version: number;
}

/** Mock em memória, com as contas e categorias do mock de lançamentos. Some ao recarregar a página. */
export function createMockRecurrencesClient(todayDate: string): RecurrencesClient {
  const civil = (date: string) => civilDateSchema.parse(date);
  const today = civil(todayDate);
  const firstDay = civil(period(today).from);
  const monthsAhead = (interval: number) =>
    nthOccurrence({ frequency: "monthly", interval, startDate: today }, 1);
  const horizon = monthsAhead(HORIZON_MONTHS);
  let next = 1;
  let recurrences: MockRecurrence[] = [];
  let entries: EntryView[] = [];

  const view = ({
    id,
    template,
    rule,
    isSubscription,
    version,
  }: MockRecurrence): RecurrenceView => ({
    id,
    ...template,
    isSubscription,
    frequency: rule.frequency,
    interval: rule.interval,
    startDate: rule.startDate,
    endDate: rule.endDate ?? null,
    count: rule.count ?? null,
    nextOccurrence: occurrencesBetween(rule, today, monthsAhead(12))[0] ?? null,
    version,
  });

  function add(
    template: MockRecurrence["template"],
    rule: RecurrenceRule,
    from = firstDay,
    skip = new Set<string>(),
    isSubscription = false,
  ): MockRecurrence {
    const row: MockRecurrence = { id: `rec-${next++}`, template, rule, isSubscription, version: 1 };
    recurrences = [...recurrences, row];
    const dates = occurrencesBetween(rule, from, horizon).filter((date) => !skip.has(date));
    entries = [
      ...entries,
      ...dates.map((date) => ({
        ...template,
        id: `rec-entry-${next++}`,
        date,
        toAccountId: null,
        recurrenceId: row.id,
        categories: oneLine(template.categoryId ?? null, template.amount),
        tagIds: [],
        paid: false,
        dueOn: date,
        deleted: false,
        version: 1,
      })),
    ];
    return row;
  }
  /** Tira os lançamentos de `from` em diante que ninguém pagou nem mexeu. */
  const removePending = (id: string, from: string) => {
    entries = entries.filter((e) => e.recurrenceId !== id || e.date < from || !isUntouched(e));
  };

  const monthly = (day: string): RecurrenceRule => ({
    frequency: "monthly",
    interval: 1,
    startDate: civil(`${today.slice(0, 7)}-${day}`),
  });
  const salary = add(
    {
      kind: "income",
      amount: 320_000,
      accountId: "conta-1",
      categoryId: "cat-salario",
      description: "Salário",
    },
    monthly("05"),
  );
  entries = entries.map((e) =>
    e.recurrenceId === salary.id && e.date.startsWith(today.slice(0, 7))
      ? { ...e, paid: true, version: 2 }
      : e,
  );
  add(
    {
      kind: "expense",
      amount: 120_000,
      accountId: "conta-1",
      categoryId: "cat-moradia",
      description: "Aluguel",
    },
    monthly("10"),
  );
  add(
    {
      kind: "expense",
      amount: 9_990,
      accountId: "conta-1",
      categoryId: "cat-moradia",
      description: "Internet",
    },
    monthly("15"),
  );
  add(
    {
      kind: "expense",
      amount: 3_990,
      accountId: "conta-1",
      categoryId: null,
      description: "Streaming",
    },
    monthly("20"),
    firstDay,
    new Set(),
    true,
  );
  // Uma academia cobrada todo mês nos extratos importados, ainda sem conta recorrente (M3-28).
  const academyLast = civil(
    new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - 13))
      .toISOString()
      .slice(0, 10),
  );
  let suggestions: SubscriptionSuggestion[] = [
    {
      key: "academia forma",
      description: "Academia Forma",
      amount: 8_990,
      frequency: "monthly",
      accountId: "conta-1",
      categoryId: null,
      charges: 3,
      lastDate: academyLast,
      nextDate: nthOccurrence({ frequency: "monthly", interval: 1, startDate: academyLast }, 1),
      recurrenceId: null,
    },
  ];

  return {
    mock: true,
    async list() {
      return { ok: true, value: recurrences.map(view).filter((r) => r.nextOccurrence !== null) };
    },
    async create(input) {
      const row = add(
        {
          kind: input.kind,
          amount: input.amount,
          accountId: input.accountId,
          categoryId: input.categoryId ?? null,
          description: input.description ?? null,
        },
        {
          frequency: input.frequency,
          interval: input.interval,
          startDate: civil(input.startDate),
          ...(input.endDate ? { endDate: civil(input.endDate) } : {}),
          ...(input.count ? { count: input.count } : {}),
        },
        firstDay,
        new Set(),
        input.kind === "expense" && input.isSubscription === true,
      );
      return { ok: true, value: view(row) };
    },
    async entries(recurrenceId) {
      return {
        ok: true,
        value: entries.filter((e) => e.recurrenceId === recurrenceId).sort(byDate),
      };
    },
    async updateOne(entryId, { version, ...changes }) {
      const current = entries.find((e) => e.id === entryId);
      if (!current) return { ok: false, message: mockTexts.entryNotFound };
      if (current.version !== version) return { ok: false, message: mockTexts.entryConflict };
      const updated: EntryView = { ...current, ...changes, version: version + 1 };
      // Igual ao mock dos lançamentos: sem divisão, a única linha acompanha categoria e valor.
      if (changes.categories) updated.categoryId = changes.categories[0]?.categoryId ?? null;
      else if (current.categories.length < 2)
        updated.categories = oneLine(updated.categoryId, updated.amount);
      entries = entries.map((e) => (e.id === entryId ? updated : e));
      return { ok: true, value: updated };
    },
    async updateFuture(id, { version, from: fromDate, ...changes }) {
      const from = civil(fromDate);
      const current = recurrences.find((r) => r.id === id);
      if (!current) return { ok: false, message: mockTexts.notFound };
      if (current.version !== version) return { ok: false, message: mockTexts.versionConflict };
      let split: ReturnType<typeof splitRecurrence>;
      try {
        split = splitRecurrence(current.rule, from);
      } catch {
        return { ok: false, message: mockTexts.notAnOccurrence };
      }
      const { before, after } = split;
      recurrences = before
        ? recurrences.map((r) => (r.id === id ? { ...r, rule: before, version: version + 1 } : r))
        : recurrences.filter((r) => r.id !== id);
      removePending(id, from);
      const kept = entries.filter((e) => e.recurrenceId === id && e.date >= from);
      const row = add(
        { ...current.template, ...changes },
        after,
        from,
        new Set(kept.map((e) => e.date)),
        current.isSubscription,
      );
      return { ok: true, value: view(row) };
    },
    async stop(id) {
      if (!recurrences.some((r) => r.id === id)) return { ok: false, message: mockTexts.notFound };
      recurrences = recurrences.filter((r) => r.id !== id);
      removePending(id, today);
      return { ok: true, value: null };
    },
    async subscriptions() {
      const live = recurrences.filter(
        (r) => r.isSubscription && r.template.kind === "expense" && view(r).nextOccurrence !== null,
      );
      const totals = subscriptionTotals(
        live.map((r) => ({ rule: r.rule, amount: moneyCentsSchema.parse(r.template.amount) })),
        today,
      );
      return {
        ok: true,
        value: {
          from: totals.from,
          to: totals.to,
          monthlyTotal: totals.monthly,
          yearlyTotal: totals.yearly,
          items: live.map((r, index) => ({
            ...view(r),
            yearlyAmount: totals.items[index]!.yearly,
            monthlyAmount: totals.items[index]!.monthly,
          })),
        },
      };
    },
    async markSubscription(id, { version, isSubscription }) {
      const current = recurrences.find((r) => r.id === id);
      if (!current) return { ok: false, message: mockTexts.notFound };
      if (current.version !== version) return { ok: false, message: mockTexts.versionConflict };
      if (current.template.kind !== "expense")
        return { ok: false, message: mockTexts.notAnExpense };
      if (current.isSubscription === isSubscription) return { ok: true, value: view(current) };
      const updated = { ...current, isSubscription, version: version + 1 };
      recurrences = recurrences.map((r) => (r.id === id ? updated : r));
      return { ok: true, value: view(updated) };
    },
    async suggestions() {
      return { ok: true, value: suggestions };
    },
    async acceptSuggestion(key) {
      const found = suggestions.find((s) => s.key === key);
      if (!found) return { ok: false, message: mockTexts.suggestionNotFound };
      suggestions = suggestions.filter((s) => s.key !== key);
      const row = add(
        {
          kind: "expense",
          amount: found.amount,
          accountId: found.accountId,
          categoryId: found.categoryId,
          description: found.description,
        },
        { frequency: found.frequency, interval: 1, startDate: civil(found.nextDate) },
        firstDay,
        new Set(),
        true,
      );
      return { ok: true, value: view(row) };
    },
    async dismissSuggestion(key) {
      suggestions = suggestions.filter((s) => s.key !== key);
      return { ok: true, value: null };
    },
  };
}

export function recurrencesClient(today: string): RecurrencesClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? createHttpRecurrencesClient(today) : createMockRecurrencesClient(today);
}
