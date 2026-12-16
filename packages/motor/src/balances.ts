import { moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, Entry, MoneyCents } from "@rumo/tipos";

// Saldos por conta e total (RF-CTA-02). O saldo é sempre a soma dos movimentos pagos (RNF-DAD-03).
// A soma é feita em bigint e só volta para número no fim, para nunca perder centavos.

export type BalanceOptions = {
  // Conta só os lançamentos até esta data, inclusive. Sem ela, conta todos.
  asOf?: CivilDate;
  // Contas que entram no resultado e no total, mesmo sem movimento (saldo zero).
  // Sem a lista, entram todas as contas que aparecem nos lançamentos.
  accountIds?: readonly string[];
};

export type Balances = {
  byAccount: Record<string, MoneyCents>;
  total: MoneyCents;
};

export type IncomeAndExpense = {
  // Soma das entradas, positiva.
  income: MoneyCents;
  // Soma dos gastos, positiva.
  expense: MoneyCents;
};

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

function counts(entry: Entry, asOf: CivilDate | undefined): boolean {
  return entry.paid && (asOf === undefined || entry.date <= asOf);
}

export function balances(entries: readonly Entry[], options: BalanceOptions = {}): Balances {
  const sums = new Map<string, bigint>();
  const only = options.accountIds ? new Set(options.accountIds) : undefined;
  for (const id of options.accountIds ?? []) sums.set(id, 0n);

  for (const entry of entries) {
    if (!counts(entry, options.asOf)) continue;
    for (const movement of entry.movements) {
      if (only && !only.has(movement.accountId)) continue;
      sums.set(movement.accountId, (sums.get(movement.accountId) ?? 0n) + BigInt(movement.amount));
    }
  }

  const byAccount: Record<string, MoneyCents> = {};
  let total = 0n;
  for (const [accountId, sum] of sums) {
    byAccount[accountId] = toCents(sum);
    total += sum;
  }
  return { byAccount, total: toCents(total) };
}

// Entradas e gastos pagos no período, inclusive nas duas pontas.
// Transferência, ajuste e saldo inicial não são gasto nem entrada (RF-CTA-03, RF-CTA-04).
export function incomeAndExpense(
  entries: readonly Entry[],
  from: CivilDate,
  to: CivilDate,
): IncomeAndExpense {
  let income = 0n;
  let expense = 0n;
  for (const entry of entries) {
    if (!entry.paid || entry.date < from || entry.date > to) continue;
    for (const movement of entry.movements) {
      if (entry.kind === "income") income += BigInt(movement.amount);
      if (entry.kind === "expense") expense -= BigInt(movement.amount);
    }
  }
  return { income: toCents(income), expense: toCents(expense) };
}

// Lançamento de ajuste para o saldo do app ficar igual ao do banco (RF-CTA-04).
// Devolve null quando já está igual: não existe ajuste de zero.
export function balanceAdjustment(
  accountId: string,
  date: CivilDate,
  currentBalance: MoneyCents,
  bankBalance: MoneyCents,
): Entry | null {
  const difference = BigInt(bankBalance) - BigInt(currentBalance);
  if (difference === 0n) return null;
  return {
    kind: "adjustment",
    date,
    paid: true,
    movements: [{ accountId, amount: toCents(difference) }],
  };
}
