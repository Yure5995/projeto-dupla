import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { roundRatio } from "./rounding.js";

export interface DebtInput {
  id: string;
  monthlyPayment: MoneyCents;
  remainingInstallments: number;
  // Valores desconhecidos não viram juros zero.
  remainingPrincipal: MoneyCents | null;
  monthlyRate: BasisPoints | null;
}

export interface DebtLine extends DebtInput {
  estimatedMonthlyInterest: MoneyCents | null;
  incomeShare: BasisPoints | null;
}

export interface DebtOverview {
  debts: DebtLine[];
  totalMonthlyPayment: MoneyCents;
  // Calcula sobre o total antes de arredondar. Pode diferir da soma dos percentuais por dívida.
  totalIncomeShare: BasisPoints | null;
  // Maior taxa mensal conhecida. A estimativa em reais continua em cada linha.
  // Em caso de empate, mantém a primeira dívida.
  mostExpensiveKnownDebtId: string | null;
}

const scale = 10_000n;

function nonNegative(value: number): bigint {
  const cents = moneyCentsSchema.parse(value);
  if (cents < 0) throw new RangeError("O valor em centavos não pode ser negativo.");
  return BigInt(cents);
}

export function debtOverview(debts: readonly DebtInput[], monthlyIncome: MoneyCents): DebtOverview {
  const income = nonNegative(monthlyIncome);
  const share = (payment: bigint) =>
    income === 0n ? null : basisPointsSchema.parse(Number(roundRatio(payment * scale, income)));

  let total = 0n;
  let mostExpensive: DebtLine | undefined;
  const ids = new Set<string>();
  const lines = debts.map((debt): DebtLine => {
    if (!debt.id.trim() || ids.has(debt.id)) {
      throw new RangeError("Cada dívida precisa de um identificador único.");
    }
    ids.add(debt.id);
    if (!Number.isSafeInteger(debt.remainingInstallments) || debt.remainingInstallments < 1) {
      throw new RangeError("Informe pelo menos uma parcela restante.");
    }

    const payment = nonNegative(debt.monthlyPayment);
    const balance = debt.remainingPrincipal === null ? null : nonNegative(debt.remainingPrincipal);
    const rate = debt.monthlyRate === null ? null : basisPointsSchema.parse(debt.monthlyRate);
    if (rate !== null && rate < 0) throw new RangeError("A taxa não pode ser negativa.");
    const interest =
      balance === null || rate === null
        ? null
        : moneyCentsSchema.parse(Number(roundRatio(balance * BigInt(rate), scale)));

    const line: DebtLine = {
      ...debt,
      estimatedMonthlyInterest: interest,
      incomeShare: share(payment),
    };
    total += payment;
    if (rate !== null && rate > (mostExpensive?.monthlyRate ?? -1)) {
      mostExpensive = line;
    }
    return line;
  });

  return {
    debts: lines,
    totalMonthlyPayment: moneyCentsSchema.parse(Number(total)),
    totalIncomeShare: share(total),
    mostExpensiveKnownDebtId: mostExpensive?.id ?? null,
  };
}
