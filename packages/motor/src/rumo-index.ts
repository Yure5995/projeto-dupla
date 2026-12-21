import { basisPointsSchema, civilDateSchema } from "@rumo/tipos";
import type { BasisPoints, CivilDate } from "@rumo/tipos";
import type { CategoryBudgetStatus } from "./budget.js";
import type { CashFlow } from "./cash-flow.js";
import type { GoalProgress } from "./goal-progress.js";
import { roundRatio } from "./rounding.js";
import { rumoIndexCopy } from "./rumo-index-copy.js";

// Índice Rumo (M6-08, RF-IND-01): uma nota de 0 a 100 de organização e progresso da meta, com cada
// fator explicado. Não é nota de crédito e não vai para parceiro: só a própria pessoa vê.
//
// Regras (a mesma linha está no docs/DECISOES.md):
// - Período: as 4 semanas que terminam hoje (hoje e os 27 dias antes).
// - Fatores e pesos: lançou nas últimas semanas (25), contas pagas em dia (25), dentro do orçamento
//   (20), saldo previsto sem ficar negativo (15) e progresso da meta (15). Soma 100.
// - Fator sem dado (sem limite, sem conta vencida no período, sem conta de dinheiro, sem meta) fica
//   de fora, e os pesos dos outros são refeitos na mesma proporção. Ele aparece com "como ativar".
// - Sem dados suficientes, não há nota: quem começou há menos de 14 dias, ou tem menos de 3 fatores.
// - A nota é arredondada para o inteiro mais próximo; o valor de cada fator vai de 0 a 10.000.

export const rumoIndexDays = 28;
export const rumoIndexMinDays = 14;
export const rumoIndexMinFactors = 3;

export type RumoIndexFactorKey = "recording" | "bills" | "budget" | "forecast" | "goal";

export const rumoIndexWeights: Readonly<Record<RumoIndexFactorKey, number>> = {
  recording: 25,
  bills: 25,
  budget: 20,
  forecast: 15,
  goal: 15,
};

export type RumoIndexBill = {
  // Vencimento da conta a pagar.
  dueOn: CivilDate;
  // Dia em que foi paga. Null se ainda não foi paga.
  paidOn: CivilDate | null;
};

export type RumoIndexInput = {
  today: CivilDate;
  // Desde quando a pessoa usa o app (ex.: o primeiro lançamento). Null se ainda não lançou nada.
  trackingSince: CivilDate | null;
  // Dias (em São Paulo) em que a pessoa registrou algum lançamento. Pode repetir e vir fora do período.
  entryDays: readonly CivilDate[];
  // Limites por categoria do mês de hoje (M3-01). Vazio quando a pessoa não tem limite.
  budgets: readonly Pick<CategoryBudgetStatus, "level">[];
  // Contas a pagar. Contam só as que vencem no período, antes de hoje: a de hoje ainda pode ser paga.
  bills: readonly RumoIndexBill[];
  // Saldo previsto (M3-05). Null quando não há conta de dinheiro.
  forecast: Pick<CashFlow, "firstNegative"> | null;
  // Progresso da meta (M4-08). Null quando não há meta.
  goal: Pick<GoalProgress, "status" | "monthlyPace"> | null;
};

export type RumoIndexFactor = {
  key: RumoIndexFactorKey;
  // Peso de origem, de 100. Quando falta algum fator, a nota refaz a proporção entre os que têm dado.
  weight: number;
  available: boolean;
  // De 0 a 10.000. Null quando o fator está de fora.
  value: BasisPoints | null;
  // Quantos deram certo e de quantos: semanas com lançamento, contas em dia, limites respeitados.
  // Null nos fatores que são sim ou não (previsão e meta) e nos que estão de fora.
  done: number | null;
  total: number | null;
  // O que fazer para melhorar ou para o fator passar a contar. Null quando já está em 100%.
  improve: string | null;
};

export type RumoIndex =
  | {
      status: "ready";
      // De 0 a 100.
      score: number;
      period: { from: CivilDate; to: CivilDate };
      factors: RumoIndexFactor[];
    }
  | {
      status: "notEnoughData";
      // tooNew: menos de 14 dias de uso. fewFactors: menos de 3 fatores com dado.
      reason: "tooNew" | "fewFactors";
      period: { from: CivilDate; to: CivilDate };
      factors: RumoIndexFactor[];
    };

function addDays(date: CivilDate, days: number): CivilDate {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return civilDateSchema.parse(
    new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10),
  );
}

function daysBetween(from: CivilDate, to: CivilDate): number {
  const day = (date: CivilDate) => {
    const [year, month, dayOfMonth] = date.split("-").map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, dayOfMonth) / 86_400_000;
  };
  return day(to) - day(from);
}

const share = (done: number, total: number) =>
  basisPointsSchema.parse(Math.floor((done * 10_000) / total));

const full = basisPointsSchema.parse(10_000);
const none = basisPointsSchema.parse(0);

function factor(
  key: RumoIndexFactorKey,
  value: BasisPoints | null,
  improve: string | null,
  counts: { done: number; total: number } | null = null,
): RumoIndexFactor {
  return {
    key,
    weight: rumoIndexWeights[key],
    available: value !== null,
    value,
    done: value === null ? null : (counts?.done ?? null),
    total: value === null ? null : (counts?.total ?? null),
    improve: value === full ? null : improve,
  };
}

/** Nota de organização de 0 a 100, com o valor e o "como melhorar" de cada fator. */
export function rumoIndex(input: RumoIndexInput): RumoIndex {
  const today = civilDateSchema.parse(input.today);
  const from = addDays(today, -(rumoIndexDays - 1));
  const period = { from, to: today };
  const since = input.trackingSince === null ? null : civilDateSchema.parse(input.trackingSince);

  // Semanas de 7 dias que terminam hoje. Semana inteira antes de a pessoa começar não conta.
  let recording: RumoIndexFactor;
  if (since === null) recording = factor("recording", null, rumoIndexCopy.recording.improve);
  else {
    const days = new Set(input.entryDays.map((day) => civilDateSchema.parse(day)));
    let done = 0;
    let total = 0;
    for (let week = 0; week < rumoIndexDays / 7; week++) {
      const end = addDays(today, -7 * week);
      if (end < since) break;
      total++;
      for (let step = 0; step < 7; step++) {
        if (days.has(addDays(end, -step))) {
          done++;
          break;
        }
      }
    }
    recording = factor("recording", share(done, total), rumoIndexCopy.recording.improve, {
      done,
      total,
    });
  }

  const due = input.bills.filter((bill) => {
    const dueOn = civilDateSchema.parse(bill.dueOn);
    return dueOn >= from && dueOn < today;
  });
  const onTime = due.filter(
    (bill) => bill.paidOn !== null && civilDateSchema.parse(bill.paidOn) <= bill.dueOn,
  ).length;
  const bills =
    due.length === 0
      ? factor("bills", null, rumoIndexCopy.bills.missing)
      : factor("bills", share(onTime, due.length), rumoIndexCopy.bills.improve, {
          done: onTime,
          total: due.length,
        });

  const kept = input.budgets.filter((budget) => budget.level !== "exceeded").length;
  const budget =
    input.budgets.length === 0
      ? factor("budget", null, rumoIndexCopy.budget.missing)
      : factor("budget", share(kept, input.budgets.length), rumoIndexCopy.budget.improve, {
          done: kept,
          total: input.budgets.length,
        });

  const forecast =
    input.forecast === null
      ? factor("forecast", null, rumoIndexCopy.forecast.missing)
      : factor(
          "forecast",
          input.forecast.firstNegative === null ? full : none,
          rumoIndexCopy.forecast.improve,
        );

  // Chegou lá ou chega no prazo: 100%. Atrasada mas aportando: 50%. Parou ou ainda não começou: 0.
  let goal: RumoIndexFactor;
  if (input.goal === null) goal = factor("goal", null, rumoIndexCopy.goal.missing);
  else {
    const { status, monthlyPace } = input.goal;
    if (status === "reached" || status === "onTrack") goal = factor("goal", full, null);
    else if (status === "noPace") goal = factor("goal", none, rumoIndexCopy.goal.start);
    else
      goal = factor(
        "goal",
        monthlyPace !== null && monthlyPace > 0 ? basisPointsSchema.parse(5_000) : none,
        rumoIndexCopy.goal.late,
      );
  }

  const factors = [recording, bills, budget, forecast, goal];
  if (since === null || daysBetween(since, today) < rumoIndexMinDays)
    return { status: "notEnoughData", reason: "tooNew", period, factors };
  const counted = factors.filter((item) => item.value !== null);
  if (counted.length < rumoIndexMinFactors)
    return { status: "notEnoughData", reason: "fewFactors", period, factors };

  let weighted = 0n;
  let weights = 0n;
  for (const item of counted) {
    weighted += BigInt(item.weight) * BigInt(item.value!);
    weights += BigInt(item.weight);
  }
  const score = Number(roundRatio(weighted, weights * 100n));
  return { status: "ready", score, period, factors };
}
