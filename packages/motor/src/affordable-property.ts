import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { maxFinancingMonths } from "./financing.js";
import type { AmortizationSystem } from "./financing.js";
import { amountAtRate } from "./rounding.js";

// Até quanto posso pagar num imóvel (RF-IDE-51): o caminho contrário do financiamento (M1-07). Parte da
// parcela que cabe na renda, acha quanto dá para financiar e soma a entrada.
//
// Regras:
// - A maior parcela é uma parte da renda, menos as parcelas que a pessoa já paga.
// - No SAC, a maior parcela é a 1ª; na Price, todas são iguais.
// - A entrada precisa cobrir uma parte do preço. Quando ela é pequena, é ela que limita, e não a renda.
// - Os valores são para baixo: a parcela do resultado nunca passa da que cabe.
// - Fora da conta: seguros (MIP, DFI), tarifas, TR, ITBI e cartório, como no financiamento.

/** Parte da renda que a parcela pode ocupar: 30%. É premissa, e quem chama pode trocar. */
export const defaultIncomeShare = basisPointsSchema.parse(3_000);
/** Parte do preço que a entrada precisa cobrir: 20%. É premissa: cada banco tem a sua regra. */
export const defaultDownPaymentShare = basisPointsSchema.parse(2_000);

export interface AffordablePropertyInput {
  /** Renda por mês, em centavos. */
  monthlyIncome: MoneyCents;
  /** O que a pessoa tem para a entrada. */
  downPayment: MoneyCents;
  /** Parcelas que ela já paga por mês. Padrão: zero. */
  otherPayments?: MoneyCents;
  /** Juros ao mês, em pontos-base (0,80% a.m. = 80). */
  monthlyRate: BasisPoints;
  /** Prazo em meses. */
  months: number;
  system: AmortizationSystem;
  incomeShare?: BasisPoints;
  downPaymentShare?: BasisPoints;
}

export interface AffordableProperty {
  /** Preço do imóvel que cabe: a entrada mais o financiado. */
  price: MoneyCents;
  downPayment: MoneyCents;
  financed: MoneyCents;
  /** Maior parcela que cabe na renda. Zero quando as outras parcelas já ocupam tudo. */
  maxPayment: MoneyCents;
  /** O que impede um preço maior: a parcela que cabe na renda ou o tamanho da entrada. */
  limitedBy: "income" | "downPayment";
}

const cents = (value: bigint) => {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("Valor grande demais para centavos.");
  }
  return moneyCentsSchema.parse(Number(value));
};

function money(value: number, message: string, min: number): MoneyCents {
  if (!Number.isSafeInteger(value) || value < min) throw new RangeError(message);
  return moneyCentsSchema.parse(value);
}

function share(value: number, name: string): BasisPoints {
  if (!Number.isSafeInteger(value) || value < 0 || value > 10_000) {
    throw new RangeError(`${name} deve ficar entre 0 e 10.000 pontos-base (0% a 100%).`);
  }
  return basisPointsSchema.parse(value);
}

/** O maior valor financiado cuja maior parcela não passa de `payment`. */
function principalFor(
  system: AmortizationSystem,
  payment: bigint,
  rate: bigint,
  months: number,
): bigint {
  const base = 10_000n;
  const n = BigInt(months);
  let principal: bigint;
  if (system === "price" && rate > 0n) {
    // O contrário da Tabela Price: P = parcela × B × ((B+r)^n − B^n) / (r × (B+r)^n), com B = 10.000.
    const grown = (base + rate) ** n;
    principal = (payment * base * (grown - base ** n)) / (rate * grown);
  } else {
    // 1ª parcela = P/n + P × r/B. Fica num múltiplo de `n`, para a amortização não ter sobra na 1ª.
    principal = (payment * base * n) / (base + n * rate);
    principal -= principal % n;
  }
  // O financiamento pede pelo menos 1 centavo de amortização por mês.
  return principal < n ? 0n : principal;
}

/** O preço do imóvel que cabe na renda e na entrada da pessoa. */
export function affordableProperty(input: AffordablePropertyInput): AffordableProperty {
  const income = money(input.monthlyIncome, "A renda deve ser maior que zero.", 1);
  const down = money(input.downPayment, "A entrada deve ser zero ou mais.", 0);
  const other = money(input.otherPayments ?? 0, "As outras parcelas devem ser zero ou mais.", 0);
  const rate = share(input.monthlyRate, "A taxa ao mês");
  const incomeShare = share(input.incomeShare ?? defaultIncomeShare, "A parte da renda");
  const downShare = share(input.downPaymentShare ?? defaultDownPaymentShare, "A parte da entrada");
  const { months, system } = input;
  if (system !== "price" && system !== "sac") {
    throw new RangeError('O sistema deve ser "price" ou "sac".');
  }
  if (!Number.isSafeInteger(months) || months < 1 || months > maxFinancingMonths) {
    throw new RangeError(`O prazo deve ser um inteiro de 1 a ${maxFinancingMonths} meses.`);
  }

  const room = BigInt(amountAtRate(income, incomeShare)) - BigInt(other);
  const maxPayment = room > 0n ? room : 0n;
  const byIncome = BigInt(down) + principalFor(system, maxPayment, BigInt(rate), months);
  // Sem entrada mínima (0%), só a renda limita.
  const byDownPayment = downShare > 0 ? (BigInt(down) * 10_000n) / BigInt(downShare) : null;
  const limitedByDown = byDownPayment !== null && byDownPayment < byIncome;
  const price = limitedByDown ? byDownPayment : byIncome;
  return {
    price: cents(price),
    downPayment: down,
    financed: cents(price - BigInt(down)),
    maxPayment: cents(maxPayment),
    limitedBy: limitedByDown ? "downPayment" : "income",
  };
}
