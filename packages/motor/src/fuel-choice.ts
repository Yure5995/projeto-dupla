import { moneyCentsSchema } from "@rumo/tipos";
import type { MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

// Álcool ou gasolina (RF-IDE-46): compara o custo por quilômetro com o consumo real do carro, em vez da
// regra geral dos 70%.
//
// - Preço por litro em milésimos de real, porque a bomba mostra três casas (R$ 5,899 = 5.899).
// - Consumo em metros por litro, para aceitar 11,5 km/l sem número quebrado (11.500).

export interface FuelInput {
  /** Preço do litro, em milésimos de real. */
  pricePerLiter: number;
  /** Quantos metros o carro anda com um litro. */
  metersPerLiter: number;
}

export interface FuelChoice {
  /** O que sai mais barato por quilômetro. */
  better: "ethanol" | "gasoline" | "same";
  /** Custo para andar 100 km com cada um. */
  ethanolPer100Km: MoneyCents;
  gasolinePer100Km: MoneyCents;
  /** Quanto o mais barato economiza a cada 100 km. */
  savingsPer100Km: MoneyCents;
  /** Até que preço do litro o álcool empata ou ganha, em milésimos de real, com a gasolina de hoje. */
  ethanolWorthUpTo: number;
}

function positive(value: number, message: string): bigint {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(message);
  return BigInt(value);
}

function read(fuel: FuelInput, of: "do" | "da", name: string) {
  return {
    price: positive(fuel.pricePerLiter, `O preço ${of} ${name} deve ser maior que zero.`),
    meters: positive(fuel.metersPerLiter, `O consumo com ${name} deve ser maior que zero.`),
  };
}

/** Qual combustível sai mais barato para este carro, com os preços de hoje. */
export function fuelChoice(ethanolInput: FuelInput, gasolineInput: FuelInput): FuelChoice {
  const ethanol = read(ethanolInput, "do", "álcool");
  const gasoline = read(gasolineInput, "da", "gasolina");

  // 100 km = 100.000 m; milésimos ÷ 10 = centavos.
  const per100Km = ({ price, meters }: typeof ethanol) =>
    moneyCentsSchema.parse(Number(roundRatio(price * 10_000n, meters)));
  const ethanolPer100Km = per100Km(ethanol);
  const gasolinePer100Km = per100Km(gasoline);
  // Compara sem dividir, para o arredondamento não decidir por um centavo.
  const difference = ethanol.price * gasoline.meters - gasoline.price * ethanol.meters;

  return {
    better: difference < 0n ? "ethanol" : difference > 0n ? "gasoline" : "same",
    ethanolPer100Km,
    gasolinePer100Km,
    savingsPer100Km: moneyCentsSchema.parse(Math.abs(ethanolPer100Km - gasolinePer100Km)),
    ethanolWorthUpTo: Number((gasoline.price * ethanol.meters) / gasoline.meters),
  };
}
