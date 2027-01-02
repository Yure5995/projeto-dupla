import { describe, expect, it } from "vitest";
import { itemsTotal, itemTotal } from "../src/index.js";

describe("itens da compra (#441)", () => {
  it("multiplica a quantidade pelo preço da unidade", () => {
    expect(itemTotal({ quantityMilli: 2_000, unitPrice: 2_790 })).toBe(5_580);
  });

  it("no peso, arredonda cada item para o centavo", () => {
    // 0,532 kg × R$ 54,90 = R$ 29,2068
    expect(itemTotal({ quantityMilli: 532, unitPrice: 5_490 })).toBe(2_921);
    // 0,5 × R$ 0,01 = meio centavo
    expect(itemTotal({ quantityMilli: 500, unitPrice: 1 })).toBe(1);
  });

  it("soma os itens já arredondados; sem itens, dá zero", () => {
    const half = { quantityMilli: 500, unitPrice: 1 };
    expect(itemsTotal([half, half])).toBe(2);
    expect(itemsTotal([])).toBe(0);
  });

  it("recusa quantidade ou preço zerado, negativo ou quebrado", () => {
    expect(() => itemTotal({ quantityMilli: 0, unitPrice: 100 })).toThrow(RangeError);
    expect(() => itemTotal({ quantityMilli: 1.5, unitPrice: 100 })).toThrow(RangeError);
    expect(() => itemTotal({ quantityMilli: 1_000, unitPrice: -1 })).toThrow(RangeError);
  });
});
