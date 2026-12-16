// CÓPIA das contas do cartão do motor (M1-01 e M1-02 do Yure: `packages/motor/src/card-invoice.ts` e
// `packages/motor/src/installments.ts`), sem mudar o comportamento, como a `recurrence-rule.ts` do M2-07.
// A API ainda não depende de `@rumo/motor`: o pacote é ESM e a API é CommonJS, e a dependência nova mexe
// no package.json e no lockfile. Quando a API passar a usar o pacote, troque este arquivo pelo import e
// apague a cópia; os testes de `card-purchases.test.ts` continuam valendo.
//
// Regras (docs/DECISOES.md, M1-01 e M1-02):
// - Compra ANTES do fechamento entra na fatura que fecha naquele mês; NO dia do fechamento ou depois, na seguinte.
// - Fechamento ou vencimento num dia que o mês não tem vira o último dia do mês.
// - O vencimento cai no mês do fechamento quando, já ajustado ao mês, é depois do fechamento; senão, no seguinte.
// - Parcelas iguais em centavos; os centavos que sobram vão todos para a 1ª. A 1ª parcela entra na fatura da
//   compra e cada uma das seguintes na fatura do mês seguinte.

export interface CardBilling {
  closingDay: number;
  dueDay: number;
}

export interface CardInvoice {
  /** Mês da fatura, AAAA-MM: o mês em que ela fecha. */
  month: string;
  opensOn: string;
  closesOn: string;
  dueOn: string;
}

export const maxInstallments = 99;

type YearMonth = { year: number; month: number };

const daysIn = ({ year, month }: YearMonth) => new Date(Date.UTC(year, month, 0)).getUTCDate();

function shift({ year, month }: YearMonth, months: number): YearMonth {
  const index = year * 12 + (month - 1) + months;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

const pad = (value: number, size: number) => String(value).padStart(size, "0");

const dayIn = (ym: YearMonth, day: number) =>
  `${pad(ym.year, 4)}-${pad(ym.month, 2)}-${pad(Math.min(day, daysIn(ym)), 2)}`;

const monthKey = ({ year, month }: YearMonth) => `${pad(year, 4)}-${pad(month, 2)}`;

function monthOf(date: string): YearMonth {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return { year, month };
}

/** A fatura que fecha no mês `month` (AAAA-MM). */
export function invoiceForMonth(card: CardBilling, month: string): CardInvoice {
  const ym = monthOf(`${month}-01`);
  const closesOn = dayIn(ym, card.closingDay);
  // Compara os dias já ajustados ao mês: em fevereiro, fechamento 28 e vencimento 30 cairiam no mesmo dia.
  const dueMonth = dayIn(ym, card.dueDay) > closesOn ? ym : shift(ym, 1);
  return {
    month: monthKey(ym),
    opensOn: dayIn(shift(ym, -1), card.closingDay),
    closesOn,
    dueOn: dayIn(dueMonth, card.dueDay),
  };
}

/** A fatura em que entra uma compra feita em `purchaseDate` (AAAA-MM-DD). */
export function invoiceForPurchase(card: CardBilling, purchaseDate: string): CardInvoice {
  const ym = monthOf(purchaseDate);
  const closesThisMonth = dayIn(ym, card.closingDay);
  return invoiceForMonth(card, monthKey(purchaseDate < closesThisMonth ? ym : shift(ym, 1)));
}

/** Divide `total` em `count` parcelas iguais; os centavos que sobram vão para a 1ª. */
export function splitInstallments(total: number, count: number): number[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > maxInstallments) {
    throw new RangeError(`O número de parcelas deve ser um inteiro de 1 a ${maxInstallments}.`);
  }
  if (!Number.isSafeInteger(total) || total < count) {
    throw new RangeError("O total deve dar pelo menos 1 centavo por parcela.");
  }
  const base = Math.floor(total / count);
  const rest = total - base * count;
  return Array.from({ length: count }, (_, i) => (i === 0 ? base + rest : base));
}

/** As parcelas de uma compra no cartão, cada uma com o mês da sua fatura. */
export function installmentPlan(
  card: CardBilling,
  purchaseDate: string,
  total: number,
  count: number,
): { number: number; amount: number; invoice: CardInvoice }[] {
  const amounts = splitInstallments(total, count);
  const first = monthOf(`${invoiceForPurchase(card, purchaseDate).month}-01`);
  return amounts.map((amount, i) => ({
    number: i + 1,
    amount,
    invoice: invoiceForMonth(card, monthKey(shift(first, i))),
  }));
}
