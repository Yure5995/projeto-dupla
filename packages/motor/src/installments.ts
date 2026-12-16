import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CardBilling, CivilDate, MoneyCents } from "@rumo/tipos";
import { upcomingInvoices } from "./card-invoice.js";
import type { CardInvoice } from "./card-invoice.js";

// Parcelamento em centavos (M1-02, RF-CAR-03, RNF-DAD-04).
//
// Regras:
// - Todas as parcelas têm o mesmo valor em centavos inteiros; os centavos que sobram da divisão vão
//   todos para a 1ª parcela. Ex.: R$ 100,00 em 3x = 33,34 + 33,33 + 33,33.
// - A soma das parcelas é sempre igual ao total.
// - A 1ª parcela entra na fatura da compra (regra do M1-01) e cada uma das seguintes na fatura do mês seguinte.
// - De 1 a 99 parcelas, e o total tem de dar pelo menos 1 centavo por parcela.

export const maxInstallments = 99;

export interface Installment {
  /** Número da parcela, começando em 1. */
  number: number;
  amount: MoneyCents;
  invoice: CardInvoice;
}

/** Divide `total` em `count` parcelas iguais; os centavos que sobram vão para a 1ª. */
export function splitInstallments(total: MoneyCents, count: number): MoneyCents[] {
  const cents = moneyCentsSchema.parse(total);
  if (!Number.isSafeInteger(count) || count < 1 || count > maxInstallments) {
    throw new RangeError(`O número de parcelas deve ser um inteiro de 1 a ${maxInstallments}.`);
  }
  if (!Number.isSafeInteger(cents) || cents < count) {
    throw new RangeError("O total deve dar pelo menos 1 centavo por parcela.");
  }
  const base = Math.floor(cents / count);
  const rest = cents - base * count;
  return Array.from({ length: count }, (_, i) =>
    moneyCentsSchema.parse(i === 0 ? base + rest : base),
  );
}

/** As parcelas de uma compra no cartão, cada uma com a sua fatura. */
export function installmentPlan(
  card: CardBilling,
  purchaseDate: CivilDate,
  total: MoneyCents,
  count: number,
): Installment[] {
  const amounts = splitInstallments(total, count);
  const invoices = upcomingInvoices(card, civilDateSchema.parse(purchaseDate), count);
  return invoices.map((invoice, i) => ({
    number: i + 1,
    amount: amounts[i] as MoneyCents,
    invoice,
  }));
}
