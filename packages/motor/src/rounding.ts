import { moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";

// Arredondamento do motor em arquivo próprio: os outros arquivos importam daqui, e não do index,
// para não haver import circular.

// Arredonda para o inteiro mais próximo. Empates se afastam de zero.
export function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("O denominador deve ser positivo.");
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const magnitude = remainder < 0n ? -remainder : remainder;
  return magnitude * 2n >= denominator ? quotient + (numerator < 0n ? -1n : 1n) : quotient;
}

export function amountAtRate(amount: MoneyCents, rate: BasisPoints): MoneyCents {
  const rounded = roundRatio(BigInt(amount) * BigInt(rate), 10_000n);
  return moneyCentsSchema.parse(Number(rounded));
}
