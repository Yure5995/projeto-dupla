import { describe, expect, it } from "vitest";

import { fuelChoice } from "../src/index.js";

const fuel = (pricePerLiter: number, metersPerLiter: number) => ({ pricePerLiter, metersPerLiter });

describe("álcool ou gasolina (RF-IDE-46)", () => {
  it("compara o custo de 100 km com o consumo do carro", () => {
    // Álcool: 100 ÷ 8 = 12,5 l × R$ 4,00 = R$ 50. Gasolina: 100 ÷ 12 = 8,33 l × R$ 6,30 = R$ 52,50.
    expect(fuelChoice(fuel(4_000, 8_000), fuel(6_300, 12_000))).toEqual({
      better: "ethanol",
      ethanolPer100Km: 5_000,
      gasolinePer100Km: 5_250,
      savingsPer100Km: 250,
      ethanolWorthUpTo: 4_200,
    });
  });

  it("o consumo real muda a resposta da regra dos 70%", () => {
    // R$ 4,30 é 71,7% de R$ 6,00: pela regra geral, gasolina. Neste carro o álcool rende 75%.
    expect(fuelChoice(fuel(4_300, 9_000), fuel(6_000, 12_000)).better).toBe("ethanol");
    // E 68% já não compensa num carro em que o álcool rende só 65%.
    expect(fuelChoice(fuel(4_080, 7_800), fuel(6_000, 12_000)).better).toBe("gasoline");
  });

  it("no preço limite tanto faz, e um milésimo acima já é gasolina", () => {
    const gasoline = fuel(6_000, 12_000);
    const { ethanolWorthUpTo } = fuelChoice(fuel(4_000, 8_400), gasoline);
    expect(ethanolWorthUpTo).toBe(4_200);
    expect(fuelChoice(fuel(4_200, 8_400), gasoline)).toMatchObject({
      better: "same",
      savingsPer100Km: 0,
    });
    expect(fuelChoice(fuel(4_201, 8_400), gasoline).better).toBe("gasoline");
  });

  it("aceita consumo com casa decimal e preço com três casas", () => {
    // 11,5 km/l a R$ 5,899: R$ 51,30 a cada 100 km. 7,9 km/l a R$ 3,999: R$ 50,62.
    expect(fuelChoice(fuel(3_999, 7_900), fuel(5_899, 11_500))).toMatchObject({
      better: "ethanol",
      ethanolPer100Km: 5_062,
      gasolinePer100Km: 5_130,
      savingsPer100Km: 68,
    });
  });

  it("recusa preço e consumo que não são inteiros positivos", () => {
    const ok = fuel(4_000, 8_000);
    expect(() => fuelChoice(fuel(0, 8_000), ok)).toThrow(
      "O preço do álcool deve ser maior que zero.",
    );
    expect(() => fuelChoice(ok, fuel(6_000, 0))).toThrow(
      "O consumo com gasolina deve ser maior que zero.",
    );
    expect(() => fuelChoice(fuel(3.999, 8_000), ok)).toThrow(RangeError);
  });
});
