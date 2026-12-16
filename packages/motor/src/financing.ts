import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

// Financiamento pela Tabela Price e pelo SAC (M1-07, RF-CMP-02). Tudo em inteiros: centavos e pontos-base.
//
// Regras:
// - Juros de cada mês = saldo devedor × taxa ao mês, arredondado para o centavo (regra do `roundRatio`).
// - Price: parcela fixa = valor × i / (1 − (1 + i)^−n), calculada com frações exatas em `bigint`
//   e arredondada para o centavo. Amortização = parcela − juros. A última parcela acerta o saldo
//   (amortiza exatamente o que falta), então pode diferir alguns centavos das outras. A amortização
//   nunca passa do saldo: parcela e saldo nunca ficam negativos, e o saldo termina em zero.
// - SAC: amortização fixa = valor / n; os centavos que sobram vão para a 1ª (como no parcelamento,
//   RNF-DAD-04). Parcela = amortização + juros, caindo mês a mês.
// - Taxa zero: as duas tabelas dão parcelas iguais (com a sobra na 1ª).
// - Fora da conta: seguros (MIP, DFI), tarifas, TR e IOF. Entram quando o comparador tiver o CET.

export const maxFinancingMonths = 600;

export type AmortizationSystem = "price" | "sac";

export interface FinancingInput {
  /** Valor financiado (sem a entrada), em centavos. */
  principal: MoneyCents;
  /** Juros ao mês, em pontos-base (0,99% a.m. = 99). */
  monthlyRate: BasisPoints;
  /** Prazo em meses. */
  months: number;
}

export interface FinancingInstallment {
  /** Número da parcela, começando em 1. */
  number: number;
  payment: MoneyCents;
  interest: MoneyCents;
  amortization: MoneyCents;
  /** Saldo devedor depois desta parcela. */
  balance: MoneyCents;
}

export interface FinancingSchedule {
  system: AmortizationSystem;
  months: number;
  installments: FinancingInstallment[];
  firstPayment: MoneyCents;
  lastPayment: MoneyCents;
  /** Soma de todas as parcelas: o custo total do financiamento. */
  totalPaid: MoneyCents;
  /** Quanto se paga a mais que o valor financiado (só juros, nesta versão). */
  totalInterest: MoneyCents;
}

function validate(input: FinancingInput): { principal: bigint; rate: bigint; months: number } {
  const principal = moneyCentsSchema.parse(input.principal);
  const rate = basisPointsSchema.parse(input.monthlyRate);
  const { months } = input;
  if (!Number.isSafeInteger(principal) || principal <= 0) {
    throw new RangeError("O valor financiado deve ser maior que zero.");
  }
  if (!Number.isSafeInteger(rate) || rate < 0 || rate > 10_000) {
    throw new RangeError("A taxa ao mês deve ficar entre 0 e 10.000 pontos-base (0% a 100%).");
  }
  if (!Number.isSafeInteger(months) || months < 1 || months > maxFinancingMonths) {
    throw new RangeError(`O prazo deve ser um inteiro de 1 a ${maxFinancingMonths} meses.`);
  }
  if (principal < months) {
    throw new RangeError(
      "O valor financiado deve dar pelo menos 1 centavo de amortização por mês.",
    );
  }
  return { principal: BigInt(principal), rate: BigInt(rate), months };
}

const cents = (value: bigint) => moneyCentsSchema.parse(Number(value));

function interestOn(balance: bigint, rate: bigint): bigint {
  return roundRatio(balance * rate, 10_000n);
}

function equalSplit(principal: bigint, months: number): bigint[] {
  const n = BigInt(months);
  const base = principal / n;
  const rest = principal - base * n;
  return Array.from({ length: months }, (_, i) => (i === 0 ? base + rest : base));
}

function pricePaymentExact(principal: bigint, rate: bigint, months: number): bigint {
  // Sem juros, a parcela normal é a divisão inteira; a sobra vai para a 1ª (ver `equalSplit`).
  if (rate === 0n) return principal / BigInt(months);
  // PMT = P × i / (1 − (1+i)^−n) = P × r × (B+r)^n / (B × ((B+r)^n − B^n)), com B = 10.000.
  const base = 10_000n;
  const grown = (base + rate) ** BigInt(months);
  const flat = base ** BigInt(months);
  return roundRatio(principal * rate * grown, base * (grown - flat));
}

/** Parcela fixa da Tabela Price, em centavos. */
export function pricePayment(input: FinancingInput): MoneyCents {
  const { principal, rate, months } = validate(input);
  return cents(pricePaymentExact(principal, rate, months));
}

function row(number: number, interest: bigint, amortization: bigint, balance: bigint) {
  return {
    number,
    payment: cents(interest + amortization),
    interest: cents(interest),
    amortization: cents(amortization),
    balance: cents(balance),
  };
}

/** Tabela completa do financiamento pelo sistema escolhido. */
export function financingSchedule(
  system: AmortizationSystem,
  input: FinancingInput,
): FinancingSchedule {
  if (system !== "price" && system !== "sac") {
    throw new RangeError('O sistema deve ser "price" ou "sac".');
  }
  const { principal, rate, months } = validate(input);
  const rows: FinancingInstallment[] = [];
  let balance = principal;

  if (system === "price" && rate > 0n) {
    const payment = pricePaymentExact(principal, rate, months);
    for (let number = 1; number <= months; number++) {
      const interest = interestOn(balance, rate);
      // Nunca amortiza mais do que deve nem menos que zero. Com valores de poucos centavos, o
      // arredondamento pode quitar antes do prazo: as parcelas que sobram ficam zeradas.
      const regular = payment - interest;
      const amortization =
        number === months ? balance : regular < 0n ? 0n : regular > balance ? balance : regular;
      balance -= amortization;
      rows.push(row(number, interest, amortization, balance));
    }
  } else {
    equalSplit(principal, months).forEach((amortization, i) => {
      const interest = interestOn(balance, rate);
      balance -= amortization;
      rows.push(row(i + 1, interest, amortization, balance));
    });
  }

  const totalPaid = rows.reduce((sum, r) => sum + BigInt(r.payment), 0n);
  const first = rows[0] as FinancingInstallment;
  const last = rows[rows.length - 1] as FinancingInstallment;
  return {
    system,
    months,
    installments: rows,
    firstPayment: first.payment,
    lastPayment: last.payment,
    totalPaid: cents(totalPaid),
    totalInterest: cents(totalPaid - principal),
  };
}
