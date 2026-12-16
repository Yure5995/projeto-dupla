import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, Entry, MoneyCents } from "@rumo/tipos";
import { daysInMonth } from "./recurrence.js";

// Retrato do mês (RF-DIA-07): quanto entra, quanto sai, quanto sobra e quanto deve.
// Usa a data do lançamento (competência, RNF-DAD-06) e conta o que já foi pago e o que está a pagar,
// para mostrar o mês inteiro. Transferência, ajuste e saldo inicial não são entrada nem gasto.

export type MonthSummary = {
  // Primeiro e último dia do mês, inclusive.
  from: CivilDate;
  to: CivilDate;
  income: MoneyCents;
  expense: MoneyCents;
  // Entra menos sai. Negativo quando o mês fecha no vermelho.
  surplus: MoneyCents;
  // Gastos do mês ou de antes que ainda estão a pagar, mais as dívidas informadas.
  owed: MoneyCents;
};

export type MonthSummaryOptions = {
  // Saldo devedor de cada dívida, positivo. As dívidas chegam no M3 (RF-DIV); até lá, quem chama informa.
  debts?: readonly MoneyCents[];
};

const monthPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

// Mês no formato AAAA-MM.
export function monthRange(month: string): { from: CivilDate; to: CivilDate } {
  const match = monthPattern.exec(month);
  if (!match) throw new RangeError("Mês deve estar no formato AAAA-MM.");
  const last = daysInMonth(Number(match[1]), Number(match[2]));
  return {
    from: civilDateSchema.parse(`${month}-01`),
    to: civilDateSchema.parse(`${month}-${String(last).padStart(2, "0")}`),
  };
}

export function monthSummary(
  entries: readonly Entry[],
  month: string,
  options: MonthSummaryOptions = {},
): MonthSummary {
  const { from, to } = monthRange(month);
  let income = 0n;
  let expense = 0n;
  let owed = 0n;

  for (const debt of options.debts ?? []) {
    if (debt < 0) throw new RangeError("O saldo devedor de uma dívida não pode ser negativo.");
    owed += BigInt(debt);
  }

  for (const entry of entries) {
    if (entry.kind !== "income" && entry.kind !== "expense") continue;
    const amount = BigInt(entry.movements[0]!.amount);
    if (entry.kind === "expense" && !entry.paid && entry.date <= to) owed -= amount;
    if (entry.date < from || entry.date > to) continue;
    if (entry.kind === "income") income += amount;
    else expense -= amount;
  }

  return {
    from,
    to,
    income: toCents(income),
    expense: toCents(expense),
    surplus: toCents(income - expense),
    owed: toCents(owed),
  };
}
