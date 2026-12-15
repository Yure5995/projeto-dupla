import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
import { revolvingCost } from "../src/index.js";

// Casos conferidos à mão (RNF-MOT-04). Juros = devido × taxa × dias / 30; IOF = 0,38% + 0,0082% × dias.
const c = (value: number) => moneyCentsSchema.parse(value);
const bp = (value: number) => basisPointsSchema.parse(value);

describe("custo do rotativo (M1-03)", () => {
  it("mês de 31 dias: R$ 1.500 de fatura, paga R$ 500, 14% a.m.", () => {
    // Devido R$ 1.000,00. Juros 100000 × 0,14 × 31/30 = 14466,67 → R$ 144,67.
    // IOF 380 + 100000 × 0,000082 × 31 = 380 + 254,2 → R$ 6,34.
    expect(
      revolvingCost({
        card: { closingDay: 5, dueDay: 15 },
        month: "2027-03",
        invoiceTotal: c(150_000),
        payment: c(50_000),
        monthlyRate: bp(1_400),
      }),
    ).toEqual({
      unpaid: 100_000,
      dueOn: "2027-03-15",
      nextDueOn: "2027-04-15",
      days: 31,
      interest: 14_467,
      interestCapped: false,
      iof: 634,
      cost: 15_101,
      nextInvoiceCharge: 115_101,
    });
  });

  it("de fevereiro para março são só 28 dias", () => {
    // Juros 100000 × 0,14 × 28/30 = 13066,67 → 13067. IOF 380 + 229,6 → 610.
    const result = revolvingCost({
      card: { closingDay: 5, dueDay: 15 },
      month: "2027-02",
      invoiceTotal: c(150_000),
      payment: c(50_000),
      monthlyRate: bp(1_400),
    });
    expect(result).toMatchObject({ days: 28, interest: 13_067, iof: 610, cost: 13_677 });
  });

  it("período de 30 dias cobra a taxa cheia do mês", () => {
    // Vence 20/04, próxima 20/05. Juros 100000 × 0,14 = 14000. IOF 380 + 246 = 626.
    const result = revolvingCost({
      card: { closingDay: 10, dueDay: 20 },
      month: "2027-04",
      invoiceTotal: c(100_001),
      payment: c(1),
      monthlyRate: bp(1_400),
    });
    expect(result).toMatchObject({ unpaid: 100_000, days: 30, interest: 14_000, iof: 626 });
  });

  it("vencimento no mês seguinte ao fechamento, virando o ano, com centavos quebrados", () => {
    // Fatura de dez/2027 fecha 25/12 e vence 05/01/2028; a próxima vence 05/02/2028: 31 dias.
    // Devido 33333. Juros 33333 × 0,0999 × 31/30 = 3440,97 → 3441.
    // IOF 33333 × 0,0038 = 126,67 → 127; 33333 × 0,000082 × 31 = 84,73 → 85.
    const result = revolvingCost({
      card: { closingDay: 25, dueDay: 5 },
      month: "2027-12",
      invoiceTotal: c(43_333),
      payment: c(10_000),
      monthlyRate: bp(999),
    });
    expect(result).toEqual({
      unpaid: 33_333,
      dueOn: "2028-01-05",
      nextDueOn: "2028-02-05",
      days: 31,
      interest: 3_441,
      interestCapped: false,
      iof: 212,
      cost: 3_653,
      nextInvoiceCharge: 36_986,
    });
  });

  it("juros param em 100% do devido (Lei 14.690/2023); o IOF fica fora do teto", () => {
    const result = revolvingCost({
      card: { closingDay: 10, dueDay: 20 },
      month: "2027-04",
      invoiceTotal: c(150_000),
      payment: c(50_000),
      monthlyRate: bp(20_000),
    });
    expect(result).toMatchObject({
      interest: 100_000,
      interestCapped: true,
      iof: 626,
      cost: 100_626,
    });
  });

  it("pagar tudo (ou mais) não custa nada", () => {
    for (const payment of [150_000, 160_000]) {
      expect(
        revolvingCost({
          card: { closingDay: 5, dueDay: 15 },
          month: "2027-03",
          invoiceTotal: c(150_000),
          payment: c(payment),
          monthlyRate: bp(1_400),
        }),
      ).toMatchObject({ unpaid: 0, interest: 0, iof: 0, cost: 0, nextInvoiceCharge: 0 });
    }
  });

  it("alíquotas do IOF podem ser trocadas", () => {
    const result = revolvingCost({
      card: { closingDay: 10, dueDay: 20 },
      month: "2027-04",
      invoiceTotal: c(150_000),
      payment: c(50_000),
      monthlyRate: bp(1_400),
      iofFixedBasisPoints: 0,
      iofDailyPerMillion: 0,
    });
    expect(result).toMatchObject({ interest: 14_000, iof: 0, cost: 14_000 });
  });

  it("recusa pagamento zero e valores negativos", () => {
    const base = {
      card: { closingDay: 5, dueDay: 15 },
      month: "2027-03",
      invoiceTotal: c(150_000),
      payment: c(50_000),
      monthlyRate: bp(1_400),
    };
    expect(() => revolvingCost({ ...base, payment: c(0) })).toThrow(RangeError);
    expect(() => revolvingCost({ ...base, payment: c(-1) })).toThrow(RangeError);
    expect(() => revolvingCost({ ...base, invoiceTotal: c(-1) })).toThrow(RangeError);
    expect(() => revolvingCost({ ...base, monthlyRate: bp(-1) })).toThrow(RangeError);
    expect(() => revolvingCost({ ...base, iofDailyPerMillion: 0.5 })).toThrow(RangeError);
    expect(() => revolvingCost({ ...base, month: "2027-13" })).toThrow(RangeError);
  });
});
