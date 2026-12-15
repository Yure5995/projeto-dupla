import { cardBillingSchema, civilDateSchema } from "@rumo/tipos";
import type { CardBilling, CivilDate } from "@rumo/tipos";

// Fatura certa (M1-01, RF-CAR-02). Só datas civis (AAAA-MM-DD), sem hora e sem relógio (RNF-MOT-03).
//
// Regras:
// - O fechamento de cada mês é o `closingDay`; em mês mais curto, o último dia do mês.
// - Compra ANTES do fechamento entra na fatura que fecha naquele mês.
//   Compra NO dia do fechamento ou depois entra na fatura seguinte (o dia do fechamento é o "melhor dia de compra").
// - O vencimento cai no mês do fechamento quando, já ajustado ao mês, é depois do fechamento; senão, no mês seguinte.
//   Ex.: fechamento 28 e vencimento 30 vencem em 30/01, mas em fevereiro vencem em 30/03, nunca no dia do fechamento.
//   Também vale o último dia do mês quando `dueDay` não existe nele.
// - Vencimento em fim de semana ou feriado não é ajustado aqui: depende do calendário de cada banco.

export interface CardInvoice {
  /** Mês da fatura, AAAA-MM: o mês em que ela fecha. */
  month: string;
  /** Primeiro dia de compra que entra nesta fatura (o dia do fechamento anterior). */
  opensOn: CivilDate;
  /** Dia do fechamento. Compras a partir dele vão para a próxima fatura. */
  closesOn: CivilDate;
  dueOn: CivilDate;
}

type YearMonth = { year: number; month: number };

function daysIn({ year, month }: YearMonth): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shift({ year, month }: YearMonth, months: number): YearMonth {
  const index = year * 12 + (month - 1) + months;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function dayIn(ym: YearMonth, day: number): CivilDate {
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  const clamped = Math.min(day, daysIn(ym));
  return civilDateSchema.parse(`${pad(ym.year, 4)}-${pad(ym.month, 2)}-${pad(clamped, 2)}`);
}

function monthOf(date: CivilDate): YearMonth {
  const [year, month] = date.split("-").map(Number) as [number, number];
  return { year, month };
}

function monthKey({ year, month }: YearMonth): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

/** A fatura que fecha no mês `month` (AAAA-MM). */
export function invoiceForMonth(input: CardBilling, month: string): CardInvoice {
  const card = cardBillingSchema.parse(input);
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) throw new RangeError("O mês deve estar no formato AAAA-MM.");
  const ym = { year: Number(match[1]), month: Number(match[2]) };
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

/** A fatura em que entra uma compra feita em `purchaseDate`. */
export function invoiceForPurchase(input: CardBilling, purchaseDate: CivilDate): CardInvoice {
  const card = cardBillingSchema.parse(input);
  const date = civilDateSchema.parse(purchaseDate);
  const ym = monthOf(date);
  const closesThisMonth = dayIn(ym, card.closingDay);
  return invoiceForMonth(card, monthKey(date < closesThisMonth ? ym : shift(ym, 1)));
}

/** A fatura aberta em `today` e as `count - 1` seguintes, em ordem (RF-CAR-04). */
export function upcomingInvoices(
  input: CardBilling,
  today: CivilDate,
  count: number,
): CardInvoice[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > 120) {
    throw new RangeError("count deve ser um inteiro de 1 a 120.");
  }
  const first = invoiceForPurchase(input, today);
  const start = monthOf(civilDateSchema.parse(`${first.month}-01`));
  return Array.from({ length: count }, (_, i) => invoiceForMonth(input, monthKey(shift(start, i))));
}
