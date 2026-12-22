import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { splitInstallments } from "./installments.js";
import { roundRatio } from "./rounding.js";

// À vista ou parcelado (RF-IDE-10): compara o desconto à vista com as parcelas.
//
// Quem parcela fica com o dinheiro rendendo até pagar cada parcela. Por isso a conta traz cada parcela
// para o valor de hoje: quanto é preciso ter hoje, rendendo a mesma taxa, para pagar tudo. Se isso é menos
// que o preço à vista, parcelar sai mais barato.
//
// - O rendimento é uma PREMISSA, já sem imposto (RF-CMP-06). Com 0%, compara só os totais.
// - Supõe que a pessoa tem o dinheiro para pagar à vista. Sem ele, não há o que comparar.

export interface CashOrInstallmentsInput {
  /** Preço à vista, já com o desconto. */
  cashPrice: MoneyCents;
  /** Soma das parcelas. */
  installmentTotal: MoneyCents;
  /** Número de parcelas, de 1 a 99. */
  count: number;
  /** Rendimento líquido ao mês do dinheiro guardado, em pontos-base (0,50% a.m. = 50). */
  monthlyRate: BasisPoints;
  /** Meses até a 1ª parcela: 0 quando é paga na hora. Padrão: 1, como na fatura do cartão. */
  firstPaymentIn?: 0 | 1;
}

export interface CashOrInstallments {
  /** O que sai mais barato em dinheiro de hoje. */
  better: "cash" | "installments" | "same";
  /** Quanto o mais barato economiza, em dinheiro de hoje. */
  savings: MoneyCents;
  /** Quanto as parcelas valem hoje. */
  installmentsToday: MoneyCents;
  /** Total parcelado menos o preço à vista: o desconto, sem contar o rendimento. */
  discount: MoneyCents;
}

/** Compara pagar à vista com parcelar e deixar o dinheiro rendendo. */
export function cashOrInstallments(input: CashOrInstallmentsInput): CashOrInstallments {
  const cash = moneyCentsSchema.parse(input.cashPrice);
  const rate = basisPointsSchema.parse(input.monthlyRate);
  const first = input.firstPaymentIn ?? 1;
  if (!Number.isSafeInteger(cash) || cash <= 0) {
    throw new RangeError("O preço à vista deve ser maior que zero.");
  }
  if (rate < 0 || rate > 10_000) {
    throw new RangeError(
      "O rendimento ao mês deve ficar entre 0 e 10.000 pontos-base (0% a 100%).",
    );
  }
  if (first !== 0 && first !== 1) {
    throw new RangeError("A 1ª parcela deve ser na hora (0) ou no mês seguinte (1).");
  }
  const payments = splitInstallments(input.installmentTotal, input.count);

  // Soma exata de parcela ÷ (1 + i)^mês, com tudo sobre (B + r)^último mês e B = 10.000.
  const base = 10_000n;
  const growth = base + BigInt(rate);
  const lastMonth = BigInt(payments.length - 1 + first);
  const sum = payments.reduce((total, payment, index) => {
    const month = BigInt(index + first);
    return total + BigInt(payment) * base ** month * growth ** (lastMonth - month);
  }, 0n);
  const today = roundRatio(sum, growth ** lastMonth);

  const difference = today - BigInt(cash);
  return {
    better: difference > 0n ? "cash" : difference < 0n ? "installments" : "same",
    savings: moneyCentsSchema.parse(Number(difference < 0n ? -difference : difference)),
    installmentsToday: moneyCentsSchema.parse(Number(today)),
    discount: moneyCentsSchema.parse(input.installmentTotal - cash),
  };
}
