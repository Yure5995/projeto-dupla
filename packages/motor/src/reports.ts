import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate, MoneyCents } from "@rumo/tipos";
import { suggestBudget, suggestionMonths } from "./budget.js";
import { monthRange } from "./month-summary.js";
import { roundRatio } from "./rounding.js";

// Relatórios do mês (M3-23, RF-REL-01 a 04): gastos por categoria, entradas e saídas dos últimos
// 12 meses, o mês comparado com a média dos anteriores e os maiores gastos.
// Seguem as regras do retrato do mês (M1-06): data do lançamento (competência), pago ou a pagar.
// Transferência, ajuste e saldo inicial não entram. Os filtros por período, conta, cartão, categoria
// e tag (RF-REL-06) ficam na API (M3-24): ela só manda as linhas que passam no filtro.

// Um pedaço de um lançamento de entrada ou de gasto, já separado por categoria. Lançamento dividido
// em várias categorias vira várias linhas com o mesmo `entryId`; sem categoria, uma linha com
// `categoryId` null.
export type ReportLine = {
  entryId: string;
  kind: "income" | "expense";
  date: CivilDate;
  // Positivo. Estorno de gasto entra negativo.
  amount: MoneyCents;
  categoryId: string | null;
};

export type CategorySpending = {
  categoryId: string | null;
  amount: MoneyCents;
  // Parte do total do gráfico, em pontos-base (10.000 = 100%). As partes somam 10.000.
  share: BasisPoints;
};

export type SpendingByCategory = {
  month: string;
  // Soma das categorias do gráfico.
  total: MoneyCents;
  // Do maior para o menor. Categoria com gasto zero ou negativo (só estorno) fica de fora.
  categories: CategorySpending[];
};

export type MonthTotals = {
  month: string;
  income: MoneyCents;
  expense: MoneyCents;
  // Entra menos sai. Negativo quando o mês fecha no vermelho.
  surplus: MoneyCents;
};

export type CategoryComparison = {
  categoryId: string | null;
  current: MoneyCents;
  // Média dos meses anteriores (os mesmos 3 da sugestão de orçamento, RF-ORC-05).
  average: MoneyCents;
  // Mês menos a média. Positivo quando gastou mais que de costume.
  difference: MoneyCents;
  // Diferença sobre a média, em pontos-base com sinal. Null quando a média é zero.
  change: number | null;
};

export type ComparisonToAverage = {
  month: string;
  // Meses usados na média: os 3 anteriores, menos os de antes de a pessoa começar a usar o app.
  monthsUsed: number;
  // Do maior gasto do mês para o menor; empate pela maior média.
  categories: CategoryComparison[];
};

export type BiggestExpense = {
  entryId: string;
  date: CivilDate;
  // O lançamento inteiro, somando as categorias.
  amount: MoneyCents;
  // Categorias do lançamento, da que levou mais para a que levou menos.
  categoryIds: (string | null)[];
};

export type ReportOptions = {
  // Desde quando a pessoa acompanha os gastos no app (o primeiro lançamento). Meses antes disso
  // não entram na média da comparação. Sem a data, entram os 3 meses.
  trackingSince?: CivilDate;
  // Quantos maiores gastos mostrar. Padrão: 5.
  biggestLimit?: number;
};

export type MonthlyReport = {
  month: string;
  byCategory: SpendingByCategory;
  // Os 12 meses que terminam em `month`, do mais antigo para o mais novo.
  last12Months: MonthTotals[];
  comparison: ComparisonToAverage;
  biggest: BiggestExpense[];
};

export const reportMonths = 12;
export const defaultBiggestLimit = 5;
// Quantos meses a comparação usa na média, para a tela explicar de onde vem.
export const comparisonMonths = suggestionMonths;

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + number - 1 + delta;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

function inMonth(line: ReportLine, from: CivilDate, to: CivilDate): boolean {
  return line.date >= from && line.date <= to;
}

const byCategoryId = (a: string | null, b: string | null) => String(a).localeCompare(String(b));

// Gastos por categoria no mês, para o gráfico (RF-REL-01). As partes somam exatamente 10.000:
// a sobra do arredondamento vai para as categorias com a maior fração perdida.
export function spendingByCategory(
  lines: readonly ReportLine[],
  month: string,
): SpendingByCategory {
  const { from, to } = monthRange(month);
  const sums = new Map<string | null, bigint>();
  for (const line of lines) {
    if (line.kind !== "expense" || !inMonth(line, from, to)) continue;
    sums.set(line.categoryId, (sums.get(line.categoryId) ?? 0n) + BigInt(line.amount));
  }

  const kept = [...sums].filter(([, amount]) => amount > 0n);
  kept.sort(([aId, a], [bId, b]) => (a === b ? byCategoryId(aId, bId) : a > b ? -1 : 1));
  const total = kept.reduce((sum, [, amount]) => sum + amount, 0n);

  const shares = kept.map(([, amount]) => ({
    floor: (amount * 10_000n) / total,
    lost: (amount * 10_000n) % total,
  }));
  let left = 10_000n - shares.reduce((sum, share) => sum + share.floor, 0n);
  const order = shares
    .map((_, index) => index)
    .sort((a, b) => {
      const diff = shares[b]!.lost - shares[a]!.lost;
      return diff === 0n ? a - b : diff > 0n ? 1 : -1;
    });
  for (const index of order) {
    if (left === 0n) break;
    shares[index]!.floor += 1n;
    left -= 1n;
  }

  return {
    month,
    total: toCents(total),
    categories: kept.map(([categoryId, amount], index) => ({
      categoryId,
      amount: toCents(amount),
      share: basisPointsSchema.parse(Number(shares[index]!.floor)),
    })),
  };
}

// Entradas e saídas mês a mês nos 12 meses que terminam em `month` (RF-REL-02).
// Mês sem lançamento aparece com zero, para o gráfico ter sempre 12 barras.
export function monthlyTotals(lines: readonly ReportLine[], month: string): MonthTotals[] {
  monthRange(month);
  const months = Array.from({ length: reportMonths }, (_, step) =>
    shiftMonth(month, step - reportMonths + 1),
  );
  const totals = new Map(months.map((m) => [m, { income: 0n, expense: 0n }]));
  for (const line of lines) {
    const bucket = totals.get(line.date.slice(0, 7));
    if (!bucket) continue;
    bucket[line.kind] += BigInt(line.amount);
  }
  return months.map((m) => {
    const { income, expense } = totals.get(m)!;
    return {
      month: m,
      income: toCents(income),
      expense: toCents(expense),
      surplus: toCents(income - expense),
    };
  });
}

// O mês comparado com a média dos meses anteriores, por categoria (RF-REL-03). A média é a mesma
// da sugestão de orçamento (M3-01): 3 meses, mês acompanhado sem gasto conta zero e meses antes de
// a pessoa começar ficam de fora. Categoria que só aparece de um lado entra com zero do outro.
export function compareToAverage(
  lines: readonly ReportLine[],
  month: string,
  options: Pick<ReportOptions, "trackingSince"> = {},
): ComparisonToAverage {
  const expenses = lines.filter((line) => line.kind === "expense");
  const suggestion = suggestBudget(
    expenses,
    month,
    options.trackingSince ? { trackingSince: options.trackingSince } : {},
  );
  const averages = new Map<string | null, bigint>(
    suggestion.categories.map((c) => [c.categoryId, BigInt(c.amount)]),
  );
  const current = new Map<string | null, bigint>(
    spendingByCategory(expenses, month).categories.map((c) => [c.categoryId, BigInt(c.amount)]),
  );

  const ids = new Set([...current.keys(), ...averages.keys()]);
  const categories: CategoryComparison[] = [...ids].map((categoryId) => {
    const now = current.get(categoryId) ?? 0n;
    const average = averages.get(categoryId) ?? 0n;
    const difference = now - average;
    return {
      categoryId,
      current: toCents(now),
      average: toCents(average),
      difference: toCents(difference),
      change: average > 0n ? Number(roundRatio(difference * 10_000n, average)) : null,
    };
  });
  categories.sort(
    (a, b) =>
      b.current - a.current || b.average - a.average || byCategoryId(a.categoryId, b.categoryId),
  );
  return { month, monthsUsed: suggestion.monthsUsed, categories };
}

// Maiores gastos do mês (RF-REL-04), por lançamento: um gasto dividido em categorias conta inteiro.
// Empate pelo mais recente.
export function biggestExpenses(
  lines: readonly ReportLine[],
  month: string,
  limit: number = defaultBiggestLimit,
): BiggestExpense[] {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError("O limite deve ser 1 ou mais.");
  const { from, to } = monthRange(month);
  const byEntry = new Map<
    string,
    { date: CivilDate; amount: bigint; categories: Map<string | null, bigint> }
  >();
  for (const line of lines) {
    if (line.kind !== "expense" || !inMonth(line, from, to)) continue;
    const entry = byEntry.get(line.entryId) ?? {
      date: line.date,
      amount: 0n,
      categories: new Map<string | null, bigint>(),
    };
    entry.amount += BigInt(line.amount);
    entry.categories.set(
      line.categoryId,
      (entry.categories.get(line.categoryId) ?? 0n) + BigInt(line.amount),
    );
    byEntry.set(line.entryId, entry);
  }

  const result = [...byEntry]
    .filter(([, entry]) => entry.amount > 0n)
    .sort(([aId, a], [bId, b]) =>
      a.amount !== b.amount
        ? a.amount > b.amount
          ? -1
          : 1
        : b.date.localeCompare(a.date) || aId.localeCompare(bId),
    )
    .slice(0, limit);

  return result.map(([entryId, entry]) => ({
    entryId,
    date: entry.date,
    amount: toCents(entry.amount),
    categoryIds: [...entry.categories]
      .sort(([aId, a], [bId, b]) => (a === b ? byCategoryId(aId, bId) : a > b ? -1 : 1))
      .map(([categoryId]) => categoryId),
  }));
}

// Os quatro relatórios do mês de uma vez, para a API (M3-24) e o fechamento do mês (M3-30).
export function monthlyReport(
  lines: readonly ReportLine[],
  month: string,
  options: ReportOptions = {},
): MonthlyReport {
  return {
    month,
    byCategory: spendingByCategory(lines, month),
    last12Months: monthlyTotals(lines, month),
    comparison: compareToAverage(lines, month, options),
    biggest: biggestExpenses(lines, month, options.biggestLimit),
  };
}
