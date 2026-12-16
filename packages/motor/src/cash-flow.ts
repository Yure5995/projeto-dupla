import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, Entry, MoneyCents, RecurrenceRule } from "@rumo/tipos";
import { balances } from "./balances.js";
import { occurrencesBetween } from "./recurrence.js";

// Saldo previsto dia a dia (M3-05, RF-FLX-01, RF-FLX-02, RF-FLX-04).
// Parte do saldo de hoje (só o que foi pago) e soma, em cada dia, o que ainda vai entrar ou sair:
// lançamentos a pagar, ocorrências de contas recorrentes e faturas de cartão.
// O cartão não entra pelos lançamentos: entra só pela fatura, no dia do vencimento. As parcelas
// futuras já estão dentro das faturas futuras, que o chamador monta (M1-01, M1-02).

export const defaultForecastDays = 30;
export const maxForecastDays = 366;

export type ForecastRecurrence = {
  rule: RecurrenceRule;
  // Com sinal: positivo entra, negativo sai.
  amount: MoneyCents;
  accountId: string;
  // Datas que já viraram lançamento e por isso já estão em `entries`. Não contam de novo.
  skip?: readonly CivilDate[];
};

export type ForecastInvoice = {
  dueDate: CivilDate;
  // Quanto ainda falta pagar da fatura, positivo. Sai da conta no vencimento.
  amount: MoneyCents;
};

export type CashFlowInput = {
  today: CivilDate;
  // Quantos dias depois de hoje. O resultado tem hoje e mais esses dias.
  days?: number;
  entries: readonly Entry[];
  // Contas de dinheiro que entram na previsão. Obrigatória: o motor não sabe qual conta é cartão, e a
  // compra no cartão entra só pela fatura. Com o cartão na lista, o mesmo gasto contaria duas vezes.
  accountIds: readonly string[];
  recurrences?: readonly ForecastRecurrence[];
  invoices?: readonly ForecastInvoice[];
};

export type CashFlowDay = {
  date: CivilDate;
  // Tudo que entra no dia, positivo.
  inflow: MoneyCents;
  // Tudo que sai no dia, positivo.
  outflow: MoneyCents;
  // Saldo no fim do dia.
  balance: MoneyCents;
};

export type CashFlow = {
  // Saldo de agora, antes do que ainda vai acontecer hoje.
  opening: MoneyCents;
  days: CashFlowDay[];
  // Primeiro dia que termina negativo (RF-FLX-02). Null quando nunca fica negativo.
  firstNegative: CivilDate | null;
  // Dia de menor saldo. No empate, o primeiro.
  lowest: { date: CivilDate; balance: MoneyCents };
};

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

function addDays(date: CivilDate, days: number): CivilDate {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return civilDateSchema.parse(
    new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10),
  );
}

export function cashFlow(input: CashFlowInput): CashFlow {
  const today = civilDateSchema.parse(input.today);
  const days = input.days ?? defaultForecastDays;
  if (!Number.isInteger(days) || days < 1 || days > maxForecastDays) {
    throw new RangeError(`A previsão vai de 1 a ${maxForecastDays} dias.`);
  }
  const last = addDays(today, days);
  if (input.accountIds.length === 0) {
    throw new RangeError("Informe ao menos uma conta de dinheiro para a previsão.");
  }
  const only = new Set(input.accountIds);
  const counts = (accountId: string) => only.has(accountId);

  // Por dia: soma do que entra e do que sai. O que já venceu e não foi pago cai hoje.
  const inflows = new Map<CivilDate, bigint>();
  const outflows = new Map<CivilDate, bigint>();
  const schedule = (date: CivilDate, amount: bigint) => {
    if (amount === 0n || date > last) return;
    const day = date < today ? today : date;
    const target = amount > 0n ? inflows : outflows;
    target.set(day, (target.get(day) ?? 0n) + (amount > 0n ? amount : -amount));
  };

  for (const entry of input.entries) {
    if (entry.paid) continue;
    // Transferência entre duas contas da previsão soma zero e não aparece.
    let net = 0n;
    for (const movement of entry.movements) {
      if (counts(movement.accountId)) net += BigInt(movement.amount);
    }
    schedule(entry.date, net);
  }

  for (const recurrence of input.recurrences ?? []) {
    if (!counts(recurrence.accountId)) continue;
    const skip = new Set(recurrence.skip ?? []);
    for (const date of occurrencesBetween(recurrence.rule, today, last)) {
      if (!skip.has(date)) schedule(date, BigInt(recurrence.amount));
    }
  }

  for (const invoice of input.invoices ?? []) {
    if (invoice.amount < 0) throw new RangeError("O valor da fatura não pode ser negativo.");
    schedule(invoice.dueDate, -BigInt(invoice.amount));
  }

  const opening = balances(input.entries, { accountIds: input.accountIds }).total;
  let balance = BigInt(opening);
  const result: CashFlowDay[] = [];
  let firstNegative: CivilDate | null = null;
  let lowest: { date: CivilDate; balance: bigint } | undefined;

  for (let offset = 0; offset <= days; offset += 1) {
    const date = addDays(today, offset);
    const inflow = inflows.get(date) ?? 0n;
    const outflow = outflows.get(date) ?? 0n;
    balance += inflow - outflow;
    result.push({
      date,
      inflow: toCents(inflow),
      outflow: toCents(outflow),
      balance: toCents(balance),
    });
    if (balance < 0n && firstNegative === null) firstNegative = date;
    if (!lowest || balance < lowest.balance) lowest = { date, balance };
  }

  return {
    opening,
    days: result,
    firstNegative,
    lowest: { date: lowest!.date, balance: toCents(lowest!.balance) },
  };
}
