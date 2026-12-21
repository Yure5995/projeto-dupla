import type { BasisPoints, Consortium, ConsortiumBid, MoneyCents } from "@rumo/tipos";
import { describe, expect, it } from "vitest";

import { comparePaths, sortByCost } from "../src/index.js";
import type { ComparePathsInput } from "../src/index.js";

// Comparador dos 3 caminhos (M4-01, RF-CMP-01, 02, 04). Os valores esperados foram conferidos fora
// do motor: o CET por busca binária em ponto flutuante e a Tabela Price pela fórmula, com o mesmo
// arredondamento (meio centavo para longe do zero).

const c = (value: number) => value as MoneyCents;
const bp = (value: number) => value as BasisPoints;

const plan: Consortium = {
  creditAmount: c(5_000_000),
  termMonths: 50,
  adminFeeRate: bp(1_500),
  reserveFundRate: bp(200),
};
const bid: ConsortiumBid = {
  contemplationMonth: 10,
  ownFunds: c(1_000_000),
  embedded: c(0),
  mode: "reduce_installment",
};

/** Carro de R$ 60.000,00 com R$ 10.000,00 guardados. */
const car: ComparePathsInput = {
  assetPrice: c(6_000_000),
  savedAmount: c(1_000_000),
  savings: { monthlyDeposit: c(100_000), monthlyRate: bp(0) },
  consortium: { plan, bid },
  financing: {
    monthlyRate: bp(0),
    months: 10,
    costs: { upfrontFees: c(100_000), monthlyFees: c(5_000) },
  },
};

describe("comparar os 3 caminhos (RF-CMP-01, 02)", () => {
  it("cada caminho com parcela, prazo, custo total e o que paga a mais que o bem", () => {
    const byPath = Object.fromEntries(comparePaths(car).map((option) => [option.path, option]));

    // Juntar sem rendimento: 50 meses de R$ 1.000,00 em cima dos R$ 10.000,00.
    expect(byPath.savings).toEqual({
      path: "savings",
      reachable: true,
      firstPayment: 100_000,
      lastPayment: 100_000,
      termMonths: 50,
      monthsToAsset: 50,
      lumpSum: 1_000_000,
      totalCost: 6_000_000,
      extraCost: 0,
      effectiveRate: null,
    });
    // Consórcio: carta de R$ 50.000,00 + 15% + 2% = R$ 58.500,00 em 50 de R$ 1.170,00;
    // a carta não cobre o carro, então faltam R$ 10.000,00 de complemento.
    expect(byPath.consortium).toEqual({
      path: "consortium",
      reachable: true,
      firstPayment: 117_000,
      lastPayment: 117_000,
      termMonths: 50,
      monthsToAsset: null,
      lumpSum: 1_000_000,
      totalCost: 6_850_000,
      extraCost: 850_000,
      effectiveRate: null,
    });
    // Lance livre de R$ 10.000,00 no mês 10: as 40 parcelas que faltam caem para R$ 920,00.
    expect(byPath.consortium_bid).toMatchObject({
      firstPayment: 117_000,
      lastPayment: 92_000,
      termMonths: 50,
      monthsToAsset: 10,
      lumpSum: 2_000_000,
      totalCost: 6_850_000,
      extraCost: 850_000,
    });
    // Financiamento a 0%: R$ 50.000,00 em 10 de R$ 5.000,00 + R$ 50,00 de seguro, e R$ 1.000,00 de
    // tarifa. O CET (0,55% a.m., 6,83% a.a.) mostra o custo que a taxa zero esconde.
    expect(byPath.financing_price).toEqual({
      path: "financing_price",
      reachable: true,
      firstPayment: 505_000,
      lastPayment: 505_000,
      termMonths: 10,
      monthsToAsset: 0,
      lumpSum: 1_100_000,
      totalCost: 6_150_000,
      extraCost: 150_000,
      effectiveRate: { monthly: 55, yearly: 683 },
    });
    expect(byPath.financing_sac).toMatchObject({
      totalCost: 6_150_000,
      effectiveRate: { monthly: 55 },
    });
  });

  it("ordena pelo menor custo total; empate segue a ordem fixa (RF-CMP-04)", () => {
    expect(comparePaths(car).map((option) => option.path)).toEqual([
      "savings",
      "financing_price",
      "financing_sac",
      "consortium",
      "consortium_bid",
    ]);
  });

  it("juntar com rendimento custa menos que o bem: o a mais fica negativo", () => {
    const [savings] = comparePaths({
      assetPrice: c(6_000_000),
      savedAmount: c(1_000_000),
      savings: { monthlyDeposit: c(100_000), monthlyRate: bp(100) },
    });
    expect(savings).toMatchObject({ termMonths: 38, totalCost: 4_745_203, extraCost: -1_254_797 });
  });

  it("juntar que não chega ao bem em 600 meses vai para o fim, sem custo", () => {
    const options = comparePaths({
      ...car,
      savings: { monthlyDeposit: c(0), monthlyRate: bp(0) },
    });
    expect(options.at(-1)).toEqual({
      path: "savings",
      reachable: false,
      firstPayment: null,
      lastPayment: null,
      termMonths: null,
      monthsToAsset: null,
      lumpSum: null,
      totalCost: null,
      extraCost: null,
      effectiveRate: null,
    });
  });

  it("já tem o dinheiro: juntar é na hora, e não há o que financiar", () => {
    const options = comparePaths({ ...car, savedAmount: c(6_000_000) });
    expect(options.find((option) => option.path === "savings")).toMatchObject({
      termMonths: 0,
      monthsToAsset: 0,
      firstPayment: 0,
      totalCost: 6_000_000,
    });
    expect(options.some((option) => option.path.startsWith("financing"))).toBe(false);
  });

  it("carta maior que o bem: sem complemento", () => {
    const [consortium] = comparePaths({
      assetPrice: c(4_000_000),
      savedAmount: c(0),
      consortium: { plan },
    });
    expect(consortium).toMatchObject({ lumpSum: 0, totalCost: 5_850_000, extraCost: 1_850_000 });
  });
});

describe("financiamento com o custo efetivo total", () => {
  it("Price de R$ 10.000,00 a 1% em 12 meses: parcela de R$ 888,49 e CET igual à taxa", () => {
    const [price] = comparePaths({
      assetPrice: c(1_000_000),
      savedAmount: c(0),
      financing: { monthlyRate: bp(100), months: 12, systems: ["price"] },
    });
    expect(price).toMatchObject({
      firstPayment: 88_849,
      lastPayment: 88_847,
      totalCost: 1_066_186,
      extraCost: 66_186,
      lumpSum: 0,
      effectiveRate: { monthly: 100, yearly: 1_268 },
    });
  });

  it("carro de R$ 60.000,00: entrada escolhida, IOF e tarifa sobem o CET de 1,99% para 2,22% ao mês", () => {
    const input: ComparePathsInput = {
      assetPrice: c(6_000_000),
      savedAmount: c(2_000_000),
      financing: {
        monthlyRate: bp(199),
        months: 48,
        downPayment: c(1_000_000),
        systems: ["price"],
        costs: { upfrontFees: c(80_000), iofRate: bp(300) },
      },
    };
    const [withCosts] = comparePaths(input);
    expect(withCosts).toMatchObject({
      firstPayment: 162_678,
      lastPayment: 162_654,
      lumpSum: 1_000_000 + 80_000 + 150_000,
      totalCost: 1_000_000 + 80_000 + 150_000 + 7_808_520,
      effectiveRate: { monthly: 222, yearly: 3_020 },
    });
    const [plain] = comparePaths({ ...input, financing: { ...input.financing!, costs: {} } });
    expect(plain?.effectiveRate?.monthly).toBe(199);
  });

  it("SAC: parcela cai mês a mês e custa menos juros que a Price", () => {
    const options = comparePaths({
      assetPrice: c(1_000_000),
      savedAmount: c(0),
      financing: { monthlyRate: bp(100), months: 12 },
    });
    expect(options.map((option) => option.path)).toEqual(["financing_sac", "financing_price"]);
    const sac = options[0]!;
    expect(sac.firstPayment).toBe(93_337);
    expect(sac.lastPayment).toBe(84_166);
    expect(sac.effectiveRate?.monthly).toBe(100);
  });

  it("imóvel em 360 meses pelo SAC, sem IOF: calcula rápido", () => {
    const started = Date.now();
    const [sac] = comparePaths({
      assetPrice: c(50_000_000),
      savedAmount: c(10_000_000),
      financing: {
        monthlyRate: bp(95),
        months: 360,
        systems: ["sac"],
        costs: { upfrontFees: c(300_000), monthlyFees: c(15_000) },
      },
    });
    expect(sac).toMatchObject({ termMonths: 360, firstPayment: 506_151, lastPayment: 127_167 });
    expect(sac?.effectiveRate?.monthly).toBeGreaterThan(95);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("com o mesmo dado, o mesmo resultado (RNF-MOT-03)", () => {
    expect(comparePaths(car)).toEqual(comparePaths(car));
  });

  it("recusa valores sem sentido", () => {
    expect(() => comparePaths({ ...car, assetPrice: c(0) })).toThrow(RangeError);
    expect(() => comparePaths({ ...car, savedAmount: c(-1) })).toThrow(RangeError);
    expect(() => comparePaths({ ...car, assetPrice: c(1.5) })).toThrow(RangeError);
    const financing = car.financing!;
    expect(() => comparePaths({ ...car, financing: { ...financing, downPayment: c(-1) } })).toThrow(
      RangeError,
    );
    expect(() =>
      comparePaths({ ...car, financing: { ...financing, costs: { iofRate: bp(10_001) } } }),
    ).toThrow(RangeError);
    expect(() =>
      comparePaths({ ...car, financing: { ...financing, costs: { monthlyFees: c(-5) } } }),
    ).toThrow(RangeError);
    expect(() =>
      comparePaths({ ...car, financing: { ...financing, costs: { upfrontFees: c(5_000_000) } } }),
    ).toThrow("As tarifas e o IOF não podem passar do valor financiado.");
  });
});

describe("sortByCost (opções de vários parceiros)", () => {
  it("junta listas na mesma ordem do comparador e mantém os campos extras", () => {
    const only = (monthlyRate: number) => ({
      assetPrice: car.assetPrice,
      savedAmount: car.savedAmount,
      financing: { ...car.financing!, monthlyRate: bp(monthlyRate) },
    });
    const a = comparePaths(only(200)).map((o) => ({ ...o, partner: "A" }));
    const b = comparePaths(only(100)).map((o) => ({ ...o, partner: "B" }));
    const sorted = sortByCost([...a, ...b]);
    const costs = sorted.map((o) => o.totalCost!);
    expect(costs).toEqual([...costs].sort((x, y) => x - y));
    expect(sorted[0]!.partner).toBe("B");
    expect(sorted).toHaveLength(4);
  });
});
