import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

// Juntar dinheiro com rendimento (M1-08, RF-CMP-01, RF-CMP-06). Tudo em inteiros: centavos e pontos-base.
//
// Regras:
// - O rendimento ao mês é uma PREMISSA que a pessoa vê e pode mudar (RF-CMP-06), já líquido de
//   imposto. O motor não promete rendimento nem escolhe investimento.
// - O que já está guardado (`initial`) começa a render no mês 1. O depósito de cada mês entra no
//   fim do mês, depois do rendimento: rende a partir do mês seguinte.
// - Rendimento do mês = saldo × taxa, arredondado para o centavo (regra do `roundRatio`).
// - Prazo máximo de 600 meses (50 anos): se não chegar à meta, `months` é `null`.

export const maxSavingsMonths = 600;

export interface SavingsRow {
  /** Mês, começando em 1. */
  month: number;
  yield: MoneyCents;
  deposit: MoneyCents;
  /** Saldo no fim do mês, já com o rendimento e o depósito. */
  balance: MoneyCents;
}

export interface SavingsPlan {
  /** Meses até chegar à meta; `null` se não chega em 600 meses. */
  months: number | null;
  rows: SavingsRow[];
  /** Quanto a pessoa pôs do bolso, contando o que já tinha. */
  totalDeposited: MoneyCents;
  totalYield: MoneyCents;
  finalBalance: MoneyCents;
}

export interface SaveUntilInput {
  /** Valor da meta (o preço à vista do bem), em centavos. */
  target: MoneyCents;
  /** O que já está guardado hoje. */
  initial: MoneyCents;
  /** Quanto a pessoa guarda por mês. */
  monthlyDeposit: MoneyCents;
  /** Rendimento líquido ao mês, em pontos-base (0,80% a.m. = 80). */
  monthlyRate: BasisPoints;
}

export interface DepositForInput {
  target: MoneyCents;
  initial: MoneyCents;
  /** Em quantos meses quer chegar à meta. */
  months: number;
  monthlyRate: BasisPoints;
}

const cents = (value: bigint) => moneyCentsSchema.parse(Number(value));

function money(value: number, name: string, allowZero: boolean): bigint {
  const parsed = moneyCentsSchema.parse(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || (!allowZero && parsed === 0)) {
    throw new RangeError(`${name} deve ser ${allowZero ? "zero ou mais" : "maior que zero"}.`);
  }
  return BigInt(parsed);
}

function rateOf(value: number): bigint {
  const rate = basisPointsSchema.parse(value);
  if (!Number.isSafeInteger(rate) || rate < 0 || rate > 10_000) {
    throw new RangeError(
      "O rendimento ao mês deve ficar entre 0 e 10.000 pontos-base (0% a 100%).",
    );
  }
  return BigInt(rate);
}

function monthsOf(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > maxSavingsMonths) {
    throw new RangeError(`O prazo deve ser um inteiro de 1 a ${maxSavingsMonths} meses.`);
  }
  return value;
}

/** Saldo no fim de `months` meses guardando `deposit` por mês. */
function balanceAfter(initial: bigint, deposit: bigint, rate: bigint, months: number): bigint {
  let balance = initial;
  for (let month = 1; month <= months; month++) {
    balance += roundRatio(balance * rate, 10_000n) + deposit;
  }
  return balance;
}

/** Em quantos meses a pessoa chega à meta guardando um valor fixo por mês. */
export function saveUntil(input: SaveUntilInput): SavingsPlan {
  const target = money(input.target, "A meta", false);
  const initial = money(input.initial, "O que já está guardado", true);
  const deposit = money(input.monthlyDeposit, "O depósito do mês", true);
  const rate = rateOf(input.monthlyRate);

  const rows: SavingsRow[] = [];
  let balance = initial;
  let totalYield = 0n;
  let months: number | null = balance >= target ? 0 : null;
  for (let month = 1; months === null && month <= maxSavingsMonths; month++) {
    const earned = roundRatio(balance * rate, 10_000n);
    balance += earned + deposit;
    totalYield += earned;
    rows.push({ month, yield: cents(earned), deposit: cents(deposit), balance: cents(balance) });
    if (balance >= target) months = month;
  }

  return {
    months,
    rows,
    totalDeposited: cents(initial + deposit * BigInt(rows.length)),
    totalYield: cents(totalYield),
    finalBalance: cents(balance),
  };
}

/** O menor depósito por mês, em centavos, para chegar à meta em `months` meses. */
export function monthlyDepositFor(input: DepositForInput): MoneyCents {
  const target = money(input.target, "A meta", false);
  const initial = money(input.initial, "O que já está guardado", true);
  const months = monthsOf(input.months);
  const rate = rateOf(input.monthlyRate);
  const reaches = (deposit: bigint) => balanceAfter(initial, deposit, rate, months) >= target;
  if (reaches(0n)) return cents(0n);

  // Estimativa pela fórmula exata (sem o arredondamento mês a mês) e ajuste de alguns centavos:
  // d = (meta × B^n − guardado × (B+r)^n) × r / (B × ((B+r)^n − B^n)), com B = 10.000.
  const n = BigInt(months);
  let deposit: bigint;
  if (rate === 0n) {
    deposit = (target - initial + n - 1n) / n;
  } else {
    const base = 10_000n;
    const grown = (base + rate) ** n;
    const flat = base ** n;
    const numerator = (target * flat - initial * grown) * rate;
    const denominator = base * (grown - flat);
    deposit = (numerator + denominator - 1n) / denominator;
  }
  while (!reaches(deposit)) deposit += 1n;
  while (deposit > 0n && reaches(deposit - 1n)) deposit -= 1n;
  return cents(deposit);
}
