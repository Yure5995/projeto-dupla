import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

// Conta fora do normal (RF-IDE-19): a conta deste mês contra a média da mesma conta nos meses anteriores.
// As três regras ficam aqui; mudar um número muda o aviso inteiro.

/** Quantos meses anteriores entram na média. Quem chama usa para buscar as contas. */
export const unusualBillHistoryMonths = 6;
/** Com menos contas que isto, não há média: nenhum aviso. */
export const unusualBillMinHistory = 3;
/** Quanto acima da média já é fora do normal: 3.000 pontos-base = 30%. */
export const unusualBillThreshold = 3_000;

export type UnusualBill = {
  average: MoneyCents;
  /** Quanto passou da média, em pontos-base: 4.500 = 45%. */
  above: BasisPoints;
};

/**
 * Compara a conta com as anteriores (centavos, positivos). Devolve `null` quando ela está dentro do normal
 * ou quando ainda há poucas contas para comparar. A comparação é exata, sem arredondar a média antes.
 */
export function unusualBill(
  amount: MoneyCents,
  previous: readonly MoneyCents[],
): UnusualBill | null {
  if ([amount, ...previous].some((value) => !Number.isSafeInteger(value) || value <= 0)) {
    throw new RangeError("Os valores das contas devem ser centavos positivos.");
  }
  if (previous.length < unusualBillMinHistory) return null;
  const total = previous.reduce((sum, value) => sum + BigInt(value), 0n);
  const count = BigInt(previous.length);
  const excess = BigInt(amount) * count - total;
  if (excess * 10_000n < total * BigInt(unusualBillThreshold)) return null;
  return {
    average: moneyCentsSchema.parse(Number(roundRatio(total, count))),
    above: basisPointsSchema.parse(Number(roundRatio(excess * 10_000n, total))),
  };
}
