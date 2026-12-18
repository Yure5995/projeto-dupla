import { basisPointsSchema, civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate, MoneyCents } from "@rumo/tipos";
import { monthRange } from "./month-summary.js";
import { roundRatio } from "./rounding.js";

// Progresso da meta de compra (M4-08, RF-MET-02, RF-MET-04): quanto já juntou, quanto falta, em que
// mês chega lá no ritmo dos aportes e se esse mês passa do prazo desejado.
//
// Regras:
// - O ritmo é a média dos aportes dos 3 meses fechados antes do atual, contando só a partir do mês do
//   primeiro aporte. Mês sem aporte entra como zero. Quem começou neste mês usa o que já pôs nele.
// - O que a pessoa já tinha guardado ao criar a meta (`initial`) conta no total, mas não no ritmo.
// - O mês atual ainda não fechou: a previsão supõe que a pessoa completa nele o valor do ritmo.
// - Sem rendimento: a previsão conta só o que a pessoa põe do bolso. Quem compara com rendimento é o
//   caminho "juntar" do comparador, com a premissa à vista (RF-CMP-06).
// - Aporte com data depois de hoje ainda não aconteceu e fica de fora.

export const goalPaceMonths = 3;
export const maxGoalMonths = 600;

export type GoalContribution = {
  date: CivilDate;
  // Sempre maior que zero.
  amount: MoneyCents;
};

export type GoalProgressInput = {
  // Valor do bem.
  target: MoneyCents;
  // O que já estava guardado quando a pessoa criou a meta.
  initial: MoneyCents;
  contributions: readonly GoalContribution[];
  today: CivilDate;
  // Prazo desejado (AAAA-MM). Chegar dentro desse mês é chegar no prazo.
  desiredMonth: string;
};

// reached: já juntou tudo. onTrack: chega até o prazo. late: passa do prazo, ou parou de aportar.
// noPace: ainda não fez nenhum aporte, e o prazo não passou.
export type GoalStatus = "reached" | "onTrack" | "late" | "noPace";

export type GoalProgress = {
  saved: MoneyCents;
  // Nunca negativo.
  remaining: MoneyCents;
  // Parte já juntada, de 0 a 10.000. Arredonda para baixo: só dá 100% com a meta completa.
  progress: BasisPoints;
  // Média por mês. Null sem nenhum aporte; zero para quem parou de aportar.
  monthlyPace: MoneyCents | null;
  // Mês (AAAA-MM) em que chega lá. Null se já chegou, se não há ritmo ou se passa de 600 meses.
  predictedMonth: string | null;
  // Meses de atraso em relação ao prazo. Zero quando não atrasa; null quando não há previsão.
  monthsLate: number | null;
  status: GoalStatus;
};

function cents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

const monthIndex = (month: string) =>
  Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

const monthAt = (index: number) =>
  `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;

/** Quanto já juntou para a meta, quanto falta e quando chega lá no ritmo dos aportes. */
export function goalProgress(input: GoalProgressInput): GoalProgress {
  const today = civilDateSchema.parse(input.today);
  monthRange(input.desiredMonth); // confere o formato AAAA-MM
  const desired = monthIndex(input.desiredMonth);
  const current = monthIndex(today);
  if (!Number.isSafeInteger(input.target) || input.target <= 0)
    throw new RangeError("O valor da meta deve ser maior que zero.");
  if (!Number.isSafeInteger(input.initial) || input.initial < 0)
    throw new RangeError("O que já estava guardado deve ser zero ou mais.");

  const target = BigInt(input.target);
  let saved = BigInt(input.initial);
  let first = current;
  let thisMonth = 0n;
  let hasContributions = false;
  const byMonth = new Map<number, bigint>();
  for (const contribution of input.contributions) {
    const date = civilDateSchema.parse(contribution.date);
    if (!Number.isSafeInteger(contribution.amount) || contribution.amount <= 0)
      throw new RangeError("O aporte deve ser maior que zero.");
    if (date > today) continue;
    const amount = BigInt(contribution.amount);
    const month = monthIndex(date);
    hasContributions = true;
    saved += amount;
    if (month === current) thisMonth += amount;
    if (month < first) first = month;
    byMonth.set(month, (byMonth.get(month) ?? 0n) + amount);
  }

  let pace: bigint | null = null;
  if (hasContributions) {
    const closedMonths = Math.min(goalPaceMonths, current - first);
    if (closedMonths === 0) pace = thisMonth;
    else {
      let sum = 0n;
      for (let step = 1; step <= closedMonths; step++) sum += byMonth.get(current - step) ?? 0n;
      pace = roundRatio(sum, BigInt(closedMonths));
    }
  }

  const reached = saved >= target;
  const remaining = reached ? 0n : target - saved;
  let predicted: number | null = null;
  if (!reached && pace !== null && pace > 0n) {
    const stillThisMonth = pace > thisMonth ? pace - thisMonth : 0n;
    const after = remaining - stillThisMonth;
    const months = after <= 0n ? 0n : (after + pace - 1n) / pace;
    if (months <= BigInt(maxGoalMonths)) predicted = current + Number(months);
  }

  let status: GoalStatus;
  if (reached) status = "reached";
  else if (pace === null) status = desired < current ? "late" : "noPace";
  else status = predicted !== null && predicted <= desired ? "onTrack" : "late";

  return {
    saved: cents(saved),
    remaining: cents(remaining),
    progress: basisPointsSchema.parse(reached ? 10_000 : Number((saved * 10_000n) / target)),
    monthlyPace: pace === null ? null : cents(pace),
    predictedMonth: predicted === null ? null : monthAt(predicted),
    monthsLate: predicted === null ? null : Math.max(0, predicted - desired),
    status,
  };
}
