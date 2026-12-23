import { moneyCentsSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";

// Quanto tempo a reserva aguenta sem renda (RF-IDE-78): a reserva dividida pelo gasto de um mês.
// Quem chama decide quais contas são reserva e informa o gasto do mês (o de `monthlySurplus`, só com
// os gastos). A conta não considera rendimento, inflação nem corte de gastos.

// Mês de 30 dias só para transformar a sobra do último mês em dias.
const daysPerMonth = 30n;

export type ReserveRunwayInput = {
  // Saldo de cada conta que conta como reserva. O negativo (cheque especial usado) desconta.
  balances: readonly MoneyCents[];
  // Gasto de um mês, positivo. Zero ou menos quando não há gasto para medir.
  monthlyExpense: MoneyCents;
};

export type ReserveRunway = {
  // Soma dos saldos, nunca menor que zero.
  reserve: MoneyCents;
  // Meses inteiros cobertos e os dias que sobram (0 a 29), sempre para baixo: não promete a mais.
  // Null quando não há gasto para medir.
  covers: { months: number; days: number } | null;
};

/** Quantos meses e dias a reserva cobre se a renda parar e o gasto continuar igual. */
export function reserveRunway({ balances, monthlyExpense }: ReserveRunwayInput): ReserveRunway {
  if (!Number.isSafeInteger(monthlyExpense)) throw new RangeError("O gasto deve ser um inteiro.");
  let sum = 0n;
  for (const balance of balances) {
    if (!Number.isSafeInteger(balance)) throw new RangeError("O saldo deve ser um inteiro.");
    sum += BigInt(balance);
  }
  const reserve = sum > 0n ? sum : 0n;
  if (reserve > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Valor grande demais para centavos.");
  }
  const expense = BigInt(monthlyExpense);
  return {
    reserve: moneyCentsSchema.parse(Number(reserve)),
    covers:
      expense > 0n
        ? {
            months: Number(reserve / expense),
            days: Number(((reserve % expense) * daysPerMonth) / expense),
          }
        : null,
  };
}
