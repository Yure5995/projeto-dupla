import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate, Entry, MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";
import { monthRange, monthSummary } from "./month-summary.js";

// Orçamento: "quanto ainda posso gastar?" (M3-01, RF-ORC-01, RF-ORC-03, RF-ORC-05).

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

function daysBetween(from: CivilDate, to: CivilDate): number {
  const day = (date: CivilDate) => {
    const [year, month, dayOfMonth] = date.split("-").map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, dayOfMonth) / 86_400_000;
  };
  return day(to) - day(from);
}

export type FreeToSpendOptions = {
  // Quanto a pessoa quer guardar no mês (ex.: aporte da meta), positivo. Sai do valor livre.
  reserve?: MoneyCents;
};

export type FreeToSpend = {
  // Mês de hoje, AAAA-MM.
  month: string;
  // Tudo que entra no mês, recebido ou a receber.
  income: MoneyCents;
  // Tudo que sai no mês, pago ou a pagar (contas, recorrências, compras).
  committed: MoneyCents;
  reserve: MoneyCents;
  // Entra menos sai menos o que vai guardar. Negativo quando o mês já está no vermelho.
  free: MoneyCents;
  // Dias que faltam, contando hoje.
  daysLeft: number;
  // Quanto dá para gastar por dia até o fim do mês. Arredonda para baixo e nunca é negativo.
  perDay: MoneyCents;
};

// Valor livre no mês e por dia (RF-ORC-01). Usa o retrato do mês (M1-06): mesma competência,
// mesmas regras do que é entrada e gasto.
export function freeToSpend(
  entries: readonly Entry[],
  today: CivilDate,
  options: FreeToSpendOptions = {},
): FreeToSpend {
  const reserve = options.reserve ?? moneyCentsSchema.parse(0);
  if (reserve < 0) throw new RangeError("O valor guardado não pode ser negativo.");
  const month = today.slice(0, 7);
  const summary = monthSummary(entries, month);
  const free = BigInt(summary.surplus) - BigInt(reserve);
  const daysLeft = daysBetween(today, summary.to) + 1;
  const perDay = free > 0n ? free / BigInt(daysLeft) : 0n;
  return {
    month,
    income: summary.income,
    committed: summary.expense,
    reserve,
    free: toCents(free),
    daysLeft,
    perDay: toCents(perDay),
  };
}

export type BudgetLevel = "ok" | "warning" | "exceeded";

export type CategoryBudgetStatus = {
  limit: MoneyCents;
  spent: MoneyCents;
  // Quanto ainda cabe no limite. Negativo quando passou.
  remaining: MoneyCents;
  // Quanto do limite já foi usado, em pontos-base (10.000 = 100%). Arredonda para baixo.
  used: BasisPoints;
  // Aviso aos 80% e aos 100% (RF-ORC-03).
  level: BudgetLevel;
};

export const budgetWarningAt = 8_000;
export const budgetExceededAt = 10_000;

// Situação de um limite por categoria no mês (RF-ORC-03).
export function categoryBudgetStatus(limit: MoneyCents, spent: MoneyCents): CategoryBudgetStatus {
  if (limit <= 0) throw new RangeError("O limite da categoria deve ser positivo.");
  const used = (BigInt(Math.max(spent, 0)) * 10_000n) / BigInt(limit);
  const level: BudgetLevel =
    used >= BigInt(budgetExceededAt)
      ? "exceeded"
      : used >= BigInt(budgetWarningAt)
        ? "warning"
        : "ok";
  return {
    limit,
    spent,
    remaining: toCents(BigInt(limit) - BigInt(spent)),
    used: basisPointsSchema.parse(Number(used)),
    level,
  };
}

// Um gasto já separado por categoria. Um lançamento dividido em várias categorias vira várias linhas.
export type CategorizedExpense = {
  date: CivilDate;
  // Quanto saiu, positivo. Estorno entra negativo.
  amount: MoneyCents;
  // Null para gasto sem categoria.
  categoryId: string | null;
};

export type BudgetSuggestion = {
  // Meses usados na média: os 3 anteriores, menos os de antes de a pessoa começar a usar o app.
  // Zero quando ela começou neste mês.
  monthsUsed: number;
  // Média por categoria, do maior para o menor. Categoria com média zero ou negativa fica de fora.
  categories: { categoryId: string | null; amount: MoneyCents }[];
};

export type BudgetSuggestionOptions = {
  // Desde quando a pessoa acompanha os gastos no app. Meses antes disso não entram na média; meses
  // depois entram mesmo sem gasto. Sem a data, entram os 3 meses.
  trackingSince?: CivilDate;
};

export const suggestionMonths = 3;

function previousMonth(month: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + number - 2;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// Sugestão de orçamento para `month` (AAAA-MM) pela média dos 3 meses anteriores (RF-ORC-05).
// Mês acompanhado sem gasto entra como zero. Quem começou há pouco tem a média só dos meses que já
// acompanha, para a sugestão não sair baixa demais.
export function suggestBudget(
  expenses: readonly CategorizedExpense[],
  month: string,
  options: BudgetSuggestionOptions = {},
): BudgetSuggestion {
  monthRange(month);
  const since = options.trackingSince?.slice(0, 7);
  const months: string[] = [];
  for (let current = month, step = 0; step < suggestionMonths; step++) {
    current = previousMonth(current);
    if (since === undefined || current >= since) months.push(current);
  }

  const monthsUsed = months.length;
  const categories: BudgetSuggestion["categories"] = [];
  if (monthsUsed === 0) return { monthsUsed, categories };
  const from = monthRange(months.at(-1)!).from;
  const to = monthRange(months[0]!).to;

  const sums = new Map<string | null, bigint>();
  for (const expense of expenses) {
    if (expense.date < from || expense.date > to) continue;
    sums.set(expense.categoryId, (sums.get(expense.categoryId) ?? 0n) + BigInt(expense.amount));
  }
  for (const [categoryId, sum] of sums) {
    const average = roundRatio(sum, BigInt(monthsUsed));
    if (average > 0n) categories.push({ categoryId, amount: toCents(average) });
  }
  categories.sort(
    (a, b) => b.amount - a.amount || String(a.categoryId).localeCompare(String(b.categoryId)),
  );
  return { monthsUsed, categories };
}
