import { moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, Consortium, ConsortiumBid, MoneyCents } from "@rumo/tipos";
import { consortiumWithBid, consortiumWithoutBid } from "./consortium.js";
import type { ConsortiumResult } from "./consortium.js";
import { financingSchedule } from "./financing.js";
import type { AmortizationSystem } from "./financing.js";
import { roundRatio } from "./rounding.js";
import { saveUntil } from "./savings.js";

// Comparar os 3 caminhos para o mesmo bem (M4-01, RF-CMP-01, 02, 04). Tudo em inteiros.
//
// Cada caminho responde: parcela (a 1ª e a última), prazo, quando a pessoa tem o bem, quanto sai
// de uma vez, custo total e quanto paga a mais que o valor do bem. "Custo total" é o que a compra
// custa de verdade para a pessoa:
// - Juntar e comprar à vista: valor do bem menos o rendimento do caminho. O que sobra depois da
//   compra continua dela, então não é custo. O "a mais" fica negativo: ela paga menos que o bem.
// - Consórcio: parcelas + lance livre + o complemento, quando a carta recebida não cobre o bem.
//   Sem lance, a contemplação é por sorteio: o mês em que tem o bem fica `null`.
// - Financiamento (Price e SAC): entrada + parcelas + seguros e tarifas do mês + tarifas e IOF da
//   assinatura. O custo efetivo total (CET) é a taxa que iguala o que a pessoa recebe na assinatura
//   (valor financiado menos tarifas e IOF) às parcelas com os seguros, ao mês e ao ano.
// Ordem: primeiro os caminhos que chegam ao bem, do menor custo total para o maior; empate segue a
// ordem fixa abaixo. A comissão do Rumo não é entrada desta função, então nunca muda a ordem (RF-CMP-04).
// Fora da conta, como premissas que a pessoa vê: reajuste do preço do bem e da carta, e inflação.

export type PurchasePath =
  "savings" | "consortium" | "consortium_bid" | "financing_price" | "financing_sac";

const pathOrder: PurchasePath[] = [
  "savings",
  "consortium",
  "consortium_bid",
  "financing_price",
  "financing_sac",
];

export interface FinancingCosts {
  /** Tarifas pagas na assinatura (cadastro, avaliação do bem, registro). */
  upfrontFees: MoneyCents;
  /** Seguros e tarifas cobrados junto de cada parcela. */
  monthlyFees: MoneyCents;
  /** IOF da operação, em pontos-base sobre o valor financiado, pago na assinatura. Imóvel residencial: 0. */
  iofRate: BasisPoints;
}

export interface ComparePathsInput {
  /** Valor do bem, em centavos. */
  assetPrice: MoneyCents;
  /** O que a pessoa já tem guardado: ponto de partida de juntar e entrada padrão do financiamento. */
  savedAmount: MoneyCents;
  /** Juntar: quanto guarda por mês e o rendimento ao mês (premissa, já sem imposto). */
  savings?: { monthlyDeposit: MoneyCents; monthlyRate: BasisPoints };
  /** Consórcio: o plano e, se houver, o lance. Com lance, os dois aparecem (com e sem). */
  consortium?: { plan: Consortium; bid?: ConsortiumBid };
  /** Financiamento: sem `downPayment`, a entrada é tudo o que está guardado. Sem `systems`, Price e SAC. */
  financing?: {
    monthlyRate: BasisPoints;
    months: number;
    downPayment?: MoneyCents;
    systems?: AmortizationSystem[];
    costs?: Partial<FinancingCosts>;
  };
}

export interface PathOption {
  path: PurchasePath;
  /** `false` só em juntar, quando o depósito não chega ao valor do bem em 600 meses. */
  reachable: boolean;
  firstPayment: MoneyCents | null;
  lastPayment: MoneyCents | null;
  /** Meses pagando (ou guardando). */
  termMonths: number | null;
  /** Em quantos meses a pessoa tem o bem: 0 é na hora; `null` é por sorteio ou nunca. */
  monthsToAsset: number | null;
  /** Dinheiro de uma vez: o guardado, a entrada, as tarifas e o IOF, o lance livre, o complemento. */
  lumpSum: MoneyCents | null;
  totalCost: MoneyCents | null;
  /** Custo total menos o valor do bem. Negativo: paga menos que o bem. */
  extraCost: MoneyCents | null;
  /** CET do financiamento, ao mês e ao ano, em pontos-base. `null` nos outros caminhos. */
  effectiveRate: { monthly: BasisPoints; yearly: BasisPoints } | null;
}

const cents = (value: bigint): MoneyCents => {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
};
const points = (value: bigint) => Number(value) as BasisPoints;

function money(value: number, name: string, allowZero: boolean): bigint {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new RangeError(`${name} deve ser ${allowZero ? "zero ou mais" : "maior que zero"}.`);
  }
  return BigInt(value);
}

/** Compara os caminhos pedidos e devolve do menor custo total para o maior. */
export function comparePaths(input: ComparePathsInput): PathOption[] {
  const price = money(input.assetPrice, "O valor do bem", false);
  const saved = money(input.savedAmount, "O valor guardado", true);
  const options: PathOption[] = [];
  if (input.savings) options.push(savingsOption(price, saved, input.savings));
  if (input.consortium) {
    const { plan, bid } = input.consortium;
    options.push(consortiumOption("consortium", price, consortiumWithoutBid(plan), 0n, null));
    if (bid) {
      const result = consortiumWithBid(plan, bid);
      options.push(
        consortiumOption(
          "consortium_bid",
          price,
          result,
          BigInt(bid.ownFunds),
          bid.contemplationMonth,
        ),
      );
    }
  }
  if (input.financing) options.push(...financingOptions(price, saved, input.financing));
  return sortByCost(options);
}

function savingsOption(
  price: bigint,
  saved: bigint,
  savings: NonNullable<ComparePathsInput["savings"]>,
): PathOption {
  const plan = saveUntil({
    target: cents(price),
    initial: cents(saved),
    monthlyDeposit: savings.monthlyDeposit,
    monthlyRate: savings.monthlyRate,
  });
  const base = { path: "savings" as const, effectiveRate: null };
  if (plan.months === null) {
    return {
      ...base,
      reachable: false,
      firstPayment: null,
      lastPayment: null,
      termMonths: null,
      monthsToAsset: null,
      lumpSum: null,
      totalCost: null,
      extraCost: null,
    };
  }
  const deposit = plan.months === 0 ? cents(0n) : savings.monthlyDeposit;
  const total = price - BigInt(plan.totalYield);
  return {
    ...base,
    reachable: true,
    firstPayment: deposit,
    lastPayment: deposit,
    termMonths: plan.months,
    monthsToAsset: plan.months,
    lumpSum: cents(saved),
    totalCost: cents(total),
    extraCost: cents(total - price),
  };
}

function consortiumOption(
  path: "consortium" | "consortium_bid",
  price: bigint,
  result: ConsortiumResult,
  ownFunds: bigint,
  monthsToAsset: number | null,
): PathOption {
  const credit = BigInt(result.creditReceived);
  const complement = price > credit ? price - credit : 0n;
  const total = BigInt(result.outOfPocket) + complement;
  return {
    path,
    reachable: true,
    firstPayment: result.installments[0] ?? cents(0n),
    lastPayment: result.installments.at(-1) ?? cents(0n),
    termMonths: result.termMonths,
    monthsToAsset,
    lumpSum: cents(ownFunds + complement),
    totalCost: cents(total),
    extraCost: cents(total - price),
    effectiveRate: null,
  };
}

function financingOptions(
  price: bigint,
  saved: bigint,
  financing: NonNullable<ComparePathsInput["financing"]>,
): PathOption[] {
  const down =
    financing.downPayment === undefined ? saved : money(financing.downPayment, "A entrada", true);
  // Com a entrada cobrindo o bem, não há o que financiar: o caminho não aparece.
  if (down >= price) return [];
  const principal = price - down;
  const upfrontFees = money(financing.costs?.upfrontFees ?? 0, "As tarifas da assinatura", true);
  const monthlyFees = money(financing.costs?.monthlyFees ?? 0, "Os seguros e tarifas do mês", true);
  const iofRate = financing.costs?.iofRate ?? 0;
  if (!Number.isSafeInteger(iofRate) || iofRate < 0 || iofRate > 10_000) {
    throw new RangeError("O IOF deve ficar entre 0 e 10.000 pontos-base (0% a 100%).");
  }
  const iof = roundRatio(principal * BigInt(iofRate), 10_000n);
  const systems = financing.systems ?? ["price", "sac"];

  return systems.map((system) => {
    const schedule = financingSchedule(system, {
      principal: cents(principal),
      monthlyRate: financing.monthlyRate,
      months: financing.months,
    });
    const payments = schedule.installments.map((row) => BigInt(row.payment) + monthlyFees);
    const paid = payments.reduce((sum, value) => sum + value, 0n);
    const total = down + upfrontFees + iof + paid;
    return {
      path: system === "price" ? "financing_price" : "financing_sac",
      reachable: true,
      firstPayment: cents(payments[0] ?? 0n),
      lastPayment: cents(payments.at(-1) ?? 0n),
      termMonths: schedule.months,
      monthsToAsset: 0,
      lumpSum: cents(down + upfrontFees + iof),
      totalCost: cents(total),
      extraCost: cents(total - price),
      effectiveRate: effectiveRate(principal - upfrontFees - iof, payments),
    };
  });
}

/**
 * Ordem do comparador (RF-CMP-04): os que chegam ao bem primeiro, do menor custo total para o maior;
 * empate na ordem fixa. Exportada para a API juntar as opções de vários parceiros na mesma ordem.
 */
export function sortByCost<T extends PathOption>(options: readonly T[]): T[] {
  const rank = (option: PathOption) => pathOrder.indexOf(option.path);
  return [...options].sort((a, b) => {
    if (a.reachable !== b.reachable) return a.reachable ? -1 : 1;
    const cost = (a.totalCost ?? 0) - (b.totalCost ?? 0);
    return cost !== 0 ? cost : rank(a) - rank(b);
  });
}

// CET: a taxa ao mês `r` em que o recebido na assinatura vale o mesmo que as parcelas,
// recebido = Σ parcela_k / (1 + r)^k. Busca binária em `q`, com r = q / 1.000.000.000
// (precisão de 0,0000001% ao mês, para o CET ao ano também sair certo no ponto-base), em
// inteiros: multiplicando tudo por (1.000.000.000 + q)^n, o sinal da diferença sai sem divisão.
// Taxa de 0% a 100% ao mês; o resultado é arredondado para o ponto-base.
const scale = 1_000_000_000n;

function effectiveRate(received: bigint, payments: bigint[]) {
  const monthly = monthlyRateFor(received, payments);
  const grown = (scale + monthly) ** 12n;
  const yearly = roundRatio((grown - scale ** 12n) * 10_000n, scale ** 12n);
  return { monthly: points(roundRatio(monthly, 100_000n)), yearly: points(yearly) };
}

/** Sinal de recebido × (1+r)^n − Σ parcela_k × (1+r)^(n−k), com r = q / 1.000.000.000. */
function surplus(received: bigint, payments: bigint[], q: bigint): bigint {
  let value = received;
  let power = 1n;
  for (const payment of payments) {
    power *= scale;
    value = value * (scale + q) - payment * power;
  }
  return value;
}

function monthlyRateFor(received: bigint, payments: bigint[]): bigint {
  if (received <= 0n)
    throw new RangeError("As tarifas e o IOF não podem passar do valor financiado.");
  if (surplus(received, payments, 0n) >= 0n) return 0n;
  let low = 0n;
  let high = scale;
  if (surplus(received, payments, high) < 0n) return high;
  while (high - low > 1n) {
    const middle = (low + high) / 2n;
    if (surplus(received, payments, middle) >= 0n) high = middle;
    else low = middle;
  }
  return high;
}
