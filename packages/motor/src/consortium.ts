import { moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, Consortium, ConsortiumBid, MoneyCents } from "@rumo/tipos";

// Consórcio sem lance (M1-09) e com lance (M1-10), para o comparador (RF-CMP-01, 02).
// Total do plano = carta + taxa de administração + fundo de reserva, dividido igual pelas parcelas.
// O centavo que sobra vai para a 1ª parcela (RNF-DAD-04). Reajuste da carta fica fora: é premissa do comparador.

export type ConsortiumResult = {
  // Todas as parcelas, da 1ª à última.
  installments: MoneyCents[];
  termMonths: number;
  // Soma das parcelas mais o lance livre: o que sai do bolso.
  outOfPocket: MoneyCents;
  // Carta recebida, já sem o lance embutido.
  creditReceived: MoneyCents;
  // Quanto paga a mais que a carta recebida.
  extraCost: MoneyCents;
};

function toCents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

// Valores positivos: arredonda para o centavo mais próximo, meio centavo para cima.
function percentOf(amount: bigint, rate: BasisPoints): bigint {
  return (amount * BigInt(rate) + 5_000n) / 10_000n;
}

// Divide em partes iguais; o que sobra da divisão vai para a 1ª parte.
function splitEvenly(total: bigint, parts: number): bigint[] {
  const base = total / BigInt(parts);
  const remainder = total - base * BigInt(parts);
  return Array.from({ length: parts }, (_, index) => (index === 0 ? base + remainder : base));
}

export function consortiumTotal(plan: Consortium): MoneyCents {
  const credit = BigInt(plan.creditAmount);
  return toCents(
    credit + percentOf(credit, plan.adminFeeRate) + percentOf(credit, plan.reserveFundRate),
  );
}

function result(
  installments: bigint[],
  ownFunds: bigint,
  creditReceived: bigint,
): ConsortiumResult {
  const paid = installments.reduce((sum, value) => sum + value, 0n) + ownFunds;
  return {
    installments: installments.map(toCents),
    termMonths: installments.length,
    outOfPocket: toCents(paid),
    creditReceived: toCents(creditReceived),
    extraCost: toCents(paid - creditReceived),
  };
}

// Sem lance: a pessoa paga todas as parcelas e é contemplada por sorteio em algum mês do prazo.
export function consortiumWithoutBid(plan: Consortium): ConsortiumResult {
  const installments = splitEvenly(BigInt(consortiumTotal(plan)), plan.termMonths);
  return result(installments, 0n, BigInt(plan.creditAmount));
}

// Com lance: paga as parcelas até a contemplação, dá o lance e o saldo que falta é refeito.
export function consortiumWithBid(plan: Consortium, bid: ConsortiumBid): ConsortiumResult {
  const months = bid.contemplationMonth;
  if (months >= plan.termMonths)
    throw new RangeError("A contemplação com lance tem que ser antes da última parcela.");
  if (bid.embedded > plan.creditAmount)
    throw new RangeError("O lance embutido não pode passar do valor da carta.");

  const schedule = splitEvenly(BigInt(consortiumTotal(plan)), plan.termMonths);
  const paidBefore = schedule.slice(0, months);
  const owedAfter = schedule.slice(months).reduce((sum, value) => sum + value, 0n);
  const bidTotal = BigInt(bid.ownFunds) + BigInt(bid.embedded);
  if (bidTotal > owedAfter) throw new RangeError("O lance não pode passar do saldo que falta.");
  const remaining = owedAfter - bidTotal;

  let after: bigint[] = [];
  if (remaining > 0n && bid.mode === "reduce_installment") {
    // Cada parcela precisa de pelo menos um centavo quando o lance quase quita o saldo.
    const remainingMonths = Math.min(plan.termMonths - months, Number(remaining));
    after = splitEvenly(remaining, remainingMonths);
  } else if (remaining > 0n) {
    // Mesma parcela por menos meses; a última leva o que sobra.
    const installment = schedule[schedule.length - 1]!;
    const full = Number(remaining / installment);
    const last = remaining - installment * BigInt(full);
    after = Array.from({ length: full }, () => installment);
    if (last > 0n) after.push(last);
  }

  return result(
    [...paidBefore, ...after],
    BigInt(bid.ownFunds),
    BigInt(plan.creditAmount) - BigInt(bid.embedded),
  );
}
