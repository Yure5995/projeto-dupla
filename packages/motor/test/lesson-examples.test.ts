import {
  basisPointsSchema,
  consortiumBidSchema,
  consortiumSchema,
  moneyCentsSchema,
} from "@rumo/tipos";
import type { ConsortiumBid } from "@rumo/tipos";
import { describe, expect, it } from "vitest";
// O texto das lições mora na web (M6-02, RNF-ACE-07). Este teste só lê o texto: confere que cada
// número dos exemplos sai do motor, para a lição e o comparador nunca discordarem.
import { lessonCopy, lessonKeys } from "../../../apps/web/src/lessons/copy.js";
import type { LessonKey } from "../../../apps/web/src/lessons/copy.js";
import {
  consortiumTotal,
  consortiumWithBid,
  consortiumWithoutBid,
  financingSchedule,
  formatBRL,
  saveUntil,
} from "../src/index.js";

const c = (value: number) => moneyCentsSchema.parse(value);
const bp = (value: number) => basisPointsSchema.parse(value);
const brl = (cents: number) => formatBRL(c(cents)).replace(/\u00a0/g, " ");

function lessonText(key: LessonKey): string {
  const lesson = lessonCopy.lessons.find((item) => item.key === key);
  if (!lesson) throw new Error(`Lição ${key} não encontrada.`);
  return lesson.paragraphs.join("\n");
}

function expectInLesson(key: LessonKey, values: string[]) {
  const text = lessonText(key);
  for (const value of values) expect(text, `${key}: falta "${value}"`).toContain(value);
}

describe("lições: estrutura", () => {
  it("as 5 lições, nas chaves e na ordem da API", () => {
    expect(lessonKeys).toEqual(["interest", "consortium", "bid", "financing", "down_payment"]);
    expect(lessonCopy.lessons.map((lesson) => lesson.key)).toEqual([...lessonKeys]);
    for (const lesson of lessonCopy.lessons) {
      expect(lesson.title.length).toBeGreaterThan(0);
      expect(lesson.summary.length).toBeGreaterThan(0);
      expect(lesson.paragraphs.length).toBeGreaterThan(0);
    }
  });
});

describe("lição de juros", () => {
  it("dívida de R$ 10.000,00 a 2% ao mês em 12 parcelas", () => {
    const debt = financingSchedule("price", {
      principal: c(1_000_000),
      monthlyRate: bp(200),
      months: 12,
    });
    expect(debt.installments[0]?.interest).toBe(20_000);
    expect(debt.firstPayment).toBe(94_560);
    expect(debt.lastPayment).toBe(94_555);
    expect(debt.totalPaid).toBe(1_134_715);
    expect(debt.totalInterest).toBe(134_715);
    expectInLesson("interest", [
      brl(1_000_000),
      "2% ao mês",
      "12 parcelas",
      brl(debt.installments[0]?.interest ?? 0),
      brl(debt.firstPayment),
      brl(debt.lastPayment),
      brl(debt.totalPaid),
      brl(debt.totalInterest),
    ]);
  });

  it("guardar R$ 500,00 por mês a 0,8% até R$ 10.000,00", () => {
    const input = { target: c(1_000_000), initial: c(0), monthlyDeposit: c(50_000) };
    const withYield = saveUntil({ ...input, monthlyRate: bp(80) });
    const withoutYield = saveUntil({ ...input, monthlyRate: bp(0) });
    expect(withYield.months).toBe(19);
    expect(withoutYield.months).toBe(20);
    expect(withYield.totalYield).toBe(71_602);
    expectInLesson("interest", [
      brl(50_000),
      "0,8% ao mês",
      `${withYield.months} meses`,
      "um mês antes",
      brl(withYield.totalYield),
    ]);
  });
});

// Mesmo plano nas lições de consórcio e de lance.
const plan = consortiumSchema.parse({
  creditAmount: 4_000_000,
  termMonths: 60,
  adminFeeRate: 1_500,
  reserveFundRate: 200,
});
const bid = (value: Partial<ConsortiumBid>) =>
  consortiumBidSchema.parse({
    contemplationMonth: 12,
    ownFunds: c(0),
    embedded: c(0),
    mode: "reduce_installment",
    ...value,
  });

describe("lição de consórcio", () => {
  it("carta de R$ 40.000,00 em 60 meses, 15% de administração e 2% de fundo de reserva", () => {
    const result = consortiumWithoutBid(plan);
    expect(consortiumTotal(plan)).toBe(4_680_000);
    expect(new Set(result.installments)).toEqual(new Set([78_000]));
    expect(result.extraCost).toBe(680_000);
    expectInLesson("consortium", [
      brl(plan.creditAmount),
      `${plan.termMonths} meses`,
      "15% de taxa de administração",
      "2% de fundo de reserva",
      brl(consortiumTotal(plan)),
      brl(result.installments[0] ?? 0),
      brl(result.extraCost),
    ]);
  });
});

describe("lição de lance", () => {
  it("lance livre de R$ 9.360,00 no mês 12: parcela menor ou prazo menor", () => {
    const smaller = consortiumWithBid(plan, bid({ ownFunds: c(936_000) }));
    const shorter = consortiumWithBid(plan, bid({ ownFunds: c(936_000), mode: "reduce_term" }));
    const after = smaller.installments.slice(12);
    expect(after).toHaveLength(48);
    expect(new Set(after)).toEqual(new Set([58_500]));
    expect(shorter.termMonths).toBe(48);
    expect(new Set(shorter.installments)).toEqual(new Set([78_000]));
    expect(smaller.outOfPocket).toBe(4_680_000);
    expect(shorter.outOfPocket).toBe(4_680_000);
    expectInLesson("bid", [
      brl(plan.creditAmount),
      brl(78_000),
      "12 parcelas",
      brl(936_000),
      "mês 12",
      `${after.length} parcelas que faltam`,
      brl(after[0] ?? 0),
      `termina em ${shorter.termMonths} meses`,
      `não em ${plan.termMonths}`,
      brl(smaller.outOfPocket),
    ]);
  });

  it("lance embutido de R$ 9.360,00 deixa a carta menor", () => {
    const embedded = consortiumWithBid(plan, bid({ embedded: c(936_000) }));
    expect(embedded.creditReceived).toBe(3_064_000);
    expect(embedded.outOfPocket).toBe(3_744_000);
    expect(embedded.extraCost).toBe(680_000);
    expectInLesson("bid", [
      brl(embedded.creditReceived),
      brl(embedded.outOfPocket),
      brl(embedded.extraCost),
    ]);
  });
});

// Mesmo financiamento nas lições de financiamento e de entrada.
const financing = { principal: c(3_200_000), monthlyRate: bp(150), months: 48 };

describe("lição de financiamento", () => {
  it("R$ 32.000,00 a 1,5% ao mês em 48 meses, pela Price e pelo SAC", () => {
    const price = financingSchedule("price", financing);
    const sac = financingSchedule("sac", financing);
    expect(price.installments[0]?.interest).toBe(48_000);
    expect(sac.installments[0]?.interest).toBe(48_000);
    expect(price.firstPayment).toBe(94_000);
    expect(price.lastPayment).toBe(93_999);
    expect(price.totalPaid).toBe(4_511_999);
    expect(price.totalInterest).toBe(1_311_999);
    expect(sac.firstPayment).toBe(114_698);
    expect(sac.lastPayment).toBe(67_666);
    expect(sac.totalPaid).toBe(4_376_000);
    expect(sac.totalInterest).toBe(1_176_000);
    expectInLesson("financing", [
      brl(financing.principal),
      "1,5% ao mês",
      "48 meses",
      brl(price.installments[0]?.interest ?? 0),
      brl(price.firstPayment),
      brl(price.lastPayment),
      brl(price.totalPaid),
      brl(price.totalInterest),
      brl(sac.firstPayment),
      brl(sac.lastPayment),
      brl(sac.totalPaid),
      brl(sac.totalInterest),
    ]);
  });
});

describe("lição de entrada", () => {
  it("carro de R$ 40.000,00 com R$ 8.000,00 ou R$ 16.000,00 de entrada", () => {
    const price = 4_000_000;
    const small = financingSchedule("price", { ...financing, principal: c(price - 800_000) });
    const large = financingSchedule("price", { ...financing, principal: c(price - 1_600_000) });
    expect(small.firstPayment).toBe(94_000);
    expect(small.totalInterest).toBe(1_311_999);
    expect(large.firstPayment).toBe(70_500);
    expect(large.lastPayment).toBe(70_497);
    expect(large.totalInterest).toBe(983_997);
    const saved = small.totalInterest - large.totalInterest;
    expect(saved).toBe(328_002);
    expectInLesson("down_payment", [
      brl(price),
      "1,5% ao mês",
      "48 meses",
      brl(800_000),
      brl(price - 800_000),
      brl(small.firstPayment),
      brl(small.totalInterest),
      brl(1_600_000),
      brl(price - 1_600_000),
      brl(large.firstPayment),
      brl(large.lastPayment),
      brl(large.totalInterest),
      brl(saved),
    ]);
  });

  it("juntar R$ 8.000,00 guardando R$ 700,00 por mês a 0,8%", () => {
    const plan = saveUntil({
      target: c(800_000),
      initial: c(0),
      monthlyDeposit: c(70_000),
      monthlyRate: bp(80),
    });
    expect(plan.months).toBe(11);
    expect(plan.totalDeposited).toBe(770_000);
    expect(plan.totalYield).toBe(31_549);
    expectInLesson("down_payment", [
      brl(70_000),
      "0,8% ao mês",
      `${plan.months} meses`,
      brl(plan.totalDeposited),
      brl(plan.totalYield),
    ]);
  });
});
