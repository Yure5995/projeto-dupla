import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CardBilling, CivilDate, MoneyCents } from "@rumo/tipos";
import { invoiceForMonth } from "./card-invoice.js";
import { roundRatio } from "./rounding.js";

// Custo do rotativo no pagamento parcial da fatura (M1-03, RF-CAR-05). É uma estimativa para o aviso
// antes de pagar: o valor exato vem na próxima fatura do banco.
//
// Regras:
// - O que fica devendo (fatura − pagamento) entra no rotativo do vencimento desta fatura até o vencimento
//   da próxima (é quando a pessoa paga de novo).
// - Juros: a taxa ao mês do cartão (informada pela pessoa, em pontos-base), pro rata dia sobre um mês
//   de 30 dias, sem capitalizar dentro do período: devido × taxa × dias / 30.
// - IOF de pessoa física: 0,38% fixo sobre o devido + 0,0082% ao dia. As alíquotas podem ser trocadas
//   pela entrada, porque mudam por decreto.
// - Teto da Lei 14.690/2023: os juros não passam de 100% do que ficou devendo. O IOF é imposto e fica fora do teto.
// - Pagamento zero não é rotativo (é atraso, com multa e mora): não é calculado aqui.
// - Juros, IOF fixo e IOF diário são arredondados cada um para o centavo mais próximo (regra do `roundRatio`).

/** IOF fixo sobre operação de crédito de pessoa física: 0,38%, em pontos-base. */
export const iofFixedBasisPoints = 38;
/** IOF diário de pessoa física: 0,0082% ao dia, em milionésimos (82 / 1.000.000). */
export const iofDailyPerMillion = 82;

export interface RevolvingCostInput {
  card: CardBilling;
  /** Mês da fatura que está sendo paga, AAAA-MM. */
  month: string;
  invoiceTotal: MoneyCents;
  payment: MoneyCents;
  /** Juros do rotativo ao mês, em pontos-base (14% a.m. = 1400). */
  monthlyRate: BasisPoints;
  iofFixedBasisPoints?: number;
  iofDailyPerMillion?: number;
}

export interface RevolvingCost {
  /** O que fica devendo e entra no rotativo. */
  unpaid: MoneyCents;
  dueOn: CivilDate;
  nextDueOn: CivilDate;
  /** Dias de rotativo, do vencimento desta fatura ao da próxima. */
  days: number;
  interest: MoneyCents;
  /** true quando os juros bateram no teto de 100% do devido. */
  interestCapped: boolean;
  iof: MoneyCents;
  /** Juros + IOF: quanto custa não pagar tudo agora. */
  cost: MoneyCents;
  /** Quanto o devido vira na próxima fatura: devido + custo. */
  nextInvoiceCharge: MoneyCents;
}

const dayMs = 24 * 60 * 60 * 1000;

function daysBetween(from: CivilDate, to: CivilDate): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / dayMs);
}

function nonNegativeInteger(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} deve ser um inteiro maior ou igual a zero.`);
  }
  return BigInt(value);
}

function nextMonth(month: string): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const next = m === 12 ? { year: year + 1, month: 1 } : { year, month: m + 1 };
  return `${String(next.year).padStart(4, "0")}-${String(next.month).padStart(2, "0")}`;
}

/** Quanto custa pagar só uma parte da fatura e deixar o resto no rotativo até a próxima. */
export function revolvingCost(input: RevolvingCostInput): RevolvingCost {
  const total = nonNegativeInteger(moneyCentsSchema.parse(input.invoiceTotal), "O total da fatura");
  const paid = nonNegativeInteger(moneyCentsSchema.parse(input.payment), "O pagamento");
  const rate = nonNegativeInteger(basisPointsSchema.parse(input.monthlyRate), "A taxa ao mês");
  const iofFixed = nonNegativeInteger(
    input.iofFixedBasisPoints ?? iofFixedBasisPoints,
    "O IOF fixo",
  );
  const iofDaily = nonNegativeInteger(
    input.iofDailyPerMillion ?? iofDailyPerMillion,
    "O IOF diário",
  );
  if (paid === 0n) {
    throw new RangeError("Pagamento zero não é rotativo: é atraso, com multa e juros de mora.");
  }

  const invoice = invoiceForMonth(input.card, input.month);
  const nextDueOn = invoiceForMonth(input.card, nextMonth(invoice.month)).dueOn;
  const days = daysBetween(invoice.dueOn, nextDueOn);
  const unpaid = paid >= total ? 0n : total - paid;

  const rawInterest = roundRatio(unpaid * rate * BigInt(days), 10_000n * 30n);
  const interestCapped = rawInterest > unpaid;
  const interest = interestCapped ? unpaid : rawInterest;
  const iof =
    unpaid === 0n
      ? 0n
      : roundRatio(unpaid * iofFixed, 10_000n) +
        roundRatio(unpaid * iofDaily * BigInt(days), 1_000_000n);
  const cost = interest + iof;
  const cents = (value: bigint) => moneyCentsSchema.parse(Number(value));

  return {
    unpaid: cents(unpaid),
    dueOn: invoice.dueOn,
    nextDueOn,
    days,
    interest: cents(interest),
    interestCapped,
    iof: cents(iof),
    cost: cents(cost),
    nextInvoiceCharge: cents(unpaid + cost),
  };
}
