import { consortiumBidSchema, consortiumSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { consortiumTotal, consortiumWithBid, consortiumWithoutBid } from "../src/index.js";

// Caso conferido à mão: carta de R$ 100.000,00 em 100 meses, 18% de administração e 2% de fundo de reserva.
// Total = 100.000 + 18.000 + 2.000 = R$ 120.000,00; parcela = R$ 1.200,00.
const plan = consortiumSchema.parse({
  creditAmount: 10_000_000,
  termMonths: 100,
  adminFeeRate: 1_800,
  reserveFundRate: 200,
});
const bid = (value: Record<string, unknown>) =>
  consortiumBidSchema.parse({
    contemplationMonth: 20,
    ownFunds: 0,
    embedded: 0,
    mode: "reduce_installment",
    ...value,
  });
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

describe("consórcio sem lance", () => {
  it("parcela, prazo, custo total e quanto paga a mais", () => {
    const result = consortiumWithoutBid(plan);
    expect(consortiumTotal(plan)).toBe(12_000_000);
    expect(result.termMonths).toBe(100);
    expect(new Set(result.installments)).toEqual(new Set([120_000]));
    expect(result.outOfPocket).toBe(12_000_000);
    expect(result.creditReceived).toBe(10_000_000);
    expect(result.extraCost).toBe(2_000_000);
  });

  it("o centavo que sobra vai para a 1ª parcela", () => {
    const small = consortiumSchema.parse({
      creditAmount: 1_000,
      termMonths: 3,
      adminFeeRate: 0,
      reserveFundRate: 0,
    });
    expect(consortiumWithoutBid(small).installments).toEqual([334, 333, 333]);
  });

  it("arredonda as taxas para o centavo mais próximo", () => {
    const odd = consortiumSchema.parse({
      creditAmount: 333,
      termMonths: 1,
      adminFeeRate: 1_500,
      reserveFundRate: 150,
    });
    // 333 × 15% = 49,95 → 50; 333 × 1,5% = 4,995 → 5.
    expect(consortiumTotal(odd)).toBe(388);
  });
});

describe("consórcio com lance", () => {
  it("lance livre de R$ 20.000 no mês 20 reduzindo a parcela", () => {
    // Pagou 20 × 1.200 = 24.000. Falta 120.000 − 24.000 − 20.000 = 76.000 em 80 meses = R$ 950,00.
    const result = consortiumWithBid(
      plan,
      bid({ ownFunds: 2_000_000, mode: "reduce_installment" }),
    );
    expect(result.termMonths).toBe(100);
    expect(result.installments[19]).toBe(120_000);
    expect(result.installments[20]).toBe(95_000);
    expect(result.outOfPocket).toBe(12_000_000);
    expect(result.extraCost).toBe(2_000_000);
  });

  it("um lance que quase quita o saldo não deixa parcelas zeradas", () => {
    const ownFunds = 9_600_000 - 50;
    const result = consortiumWithBid(plan, bid({ ownFunds, mode: "reduce_installment" }));

    expect(result.termMonths).toBe(70);
    expect(result.installments.slice(20)).toEqual(Array(50).fill(1));
    expect(result.outOfPocket).toBe(12_000_000);
  });

  it("lance livre de R$ 20.000 no mês 20 reduzindo o prazo", () => {
    // Faltam 76.000 com parcela de 1.200: 63 parcelas cheias e uma de R$ 400,00. Prazo 20 + 64 = 84.
    const result = consortiumWithBid(plan, bid({ ownFunds: 2_000_000, mode: "reduce_term" }));
    expect(result.termMonths).toBe(84);
    expect(result.installments.at(-2)).toBe(120_000);
    expect(result.installments.at(-1)).toBe(40_000);
    expect(sum(result.installments) + 2_000_000).toBe(12_000_000);
  });

  it("lance embutido diminui a carta recebida e aumenta o que paga a mais", () => {
    const result = consortiumWithBid(
      plan,
      bid({ ownFunds: 1_000_000, embedded: 1_000_000, mode: "reduce_installment" }),
    );
    expect(result.installments[20]).toBe(95_000);
    expect(result.creditReceived).toBe(9_000_000);
    expect(result.outOfPocket).toBe(11_000_000);
    expect(result.extraCost).toBe(2_000_000);
  });

  it("lance que quita tudo não deixa parcelas depois", () => {
    const result = consortiumWithBid(
      plan,
      bid({ contemplationMonth: 99, ownFunds: 120_000, mode: "reduce_term" }),
    );
    expect(result.termMonths).toBe(99);
    expect(result.outOfPocket).toBe(12_000_000);
  });

  it("recusa contemplação no fim, lance maior que o saldo e embutido maior que a carta", () => {
    expect(() => consortiumWithBid(plan, bid({ contemplationMonth: 100, ownFunds: 1 }))).toThrow(
      RangeError,
    );
    expect(() => consortiumWithBid(plan, bid({ ownFunds: 9_600_001 }))).toThrow(RangeError);
    expect(() => consortiumWithBid(plan, bid({ embedded: 10_000_001 }))).toThrow(RangeError);
  });

  it("o lance precisa de valor e as taxas ficam entre 0% e 100%", () => {
    expect(
      consortiumBidSchema.safeParse({
        contemplationMonth: 1,
        ownFunds: 0,
        embedded: 0,
        mode: "reduce_term",
      }).success,
    ).toBe(false);
    expect(consortiumSchema.safeParse({ ...plan, adminFeeRate: 10_001 }).success).toBe(false);
    expect(consortiumSchema.safeParse({ ...plan, reserveFundRate: -1 }).success).toBe(false);
  });
});
