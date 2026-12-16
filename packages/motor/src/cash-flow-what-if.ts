import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, MoneyCents } from "@rumo/tipos";
import type { CashFlow, CashFlowDay } from "./cash-flow.js";

// Simular "e se" (M3-08, RF-FLX-05): um gasto extra ou uma entrada a mais num dia da previsão e o
// efeito no saldo. Parte do resultado do `cashFlow` e não grava nada: é só para a pessoa ver.

export type WhatIf = {
  date: CivilDate;
  // Com sinal: positivo entra, negativo sai. Não pode ser zero.
  amount: MoneyCents;
};

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

/**
 * A mesma previsão com a mudança somada no dia dela: o saldo muda daquele dia em diante, e o
 * primeiro dia negativo e o menor saldo são calculados de novo. O saldo de agora não muda.
 */
export function simulateCashFlow(flow: CashFlow, change: WhatIf): CashFlow {
  const date = civilDateSchema.parse(change.date);
  const amount = BigInt(moneyCentsSchema.parse(change.amount));
  if (amount === 0n) throw new RangeError("Informe um valor diferente de zero para simular.");
  const first = flow.days[0];
  const last = flow.days.at(-1);
  if (!first || !last) throw new RangeError("A previsão está vazia: não há o que simular.");
  if (date < first.date || date > last.date) {
    throw new RangeError("Escolha um dia dentro da previsão.");
  }

  let delta = 0n;
  let firstNegative: CivilDate | null = null;
  let lowest: { date: CivilDate; balance: bigint } | undefined;
  const days: CashFlowDay[] = flow.days.map((day) => {
    let { inflow, outflow } = day;
    if (day.date === date) {
      delta = amount;
      if (amount > 0n) inflow = toCents(BigInt(inflow) + amount);
      else outflow = toCents(BigInt(outflow) - amount);
    }
    const balance = BigInt(day.balance) + delta;
    if (balance < 0n && firstNegative === null) firstNegative = day.date;
    if (!lowest || balance < lowest.balance) lowest = { date: day.date, balance };
    return { date: day.date, inflow, outflow, balance: toCents(balance) };
  });

  return {
    opening: flow.opening,
    days,
    firstNegative,
    lowest: { date: lowest!.date, balance: toCents(lowest!.balance) },
  };
}
