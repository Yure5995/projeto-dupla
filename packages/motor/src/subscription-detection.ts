import { civilDateSchema } from "@rumo/tipos";
import type { CivilDate, MoneyCents } from "@rumo/tipos";
import { nthOccurrence } from "./recurrence.js";

// Possíveis assinaturas nos lançamentos importados (M3-28, RF-ASS-02).
//
// O motor só aponta: quem decide é a pessoa, que responde "é" ou "não é". Uma cobrança é possível
// assinatura quando o mesmo gasto (mesma descrição, sem os números) aparece pelo menos duas vezes, uma
// por mês ou uma por ano, com valor parecido, e a última é recente. Duas no mesmo mês (o mercado, o
// aplicativo de comida) não contam: o intervalo tem que ser o de um mês ou o de um ano.

export type DetectionCharge = {
  // Quem chama escolhe: em geral o id do lançamento.
  id: string;
  date: CivilDate;
  // Centavos, positivo: o quanto saiu.
  amount: MoneyCents;
  description: string;
};

export type DetectedSubscription = {
  // A descrição sem acento, sem números e sem pontuação: é o que junta as cobranças.
  key: string;
  frequency: "monthly" | "yearly";
  // Da cobrança mais recente.
  amount: MoneyCents;
  description: string;
  lastDate: CivilDate;
  // A próxima data esperada, a partir de hoje (a de hoje conta).
  nextDate: CivilDate;
  // As cobranças que formam a sequência, da mais antiga para a mais nova.
  chargeIds: string[];
};

// Dias entre uma cobrança e a seguinte. Um mês tem de 28 a 31 dias, e o banco pode lançar alguns dias
// antes ou depois (fim de semana, feriado).
const GAP_DAYS = {
  monthly: { min: 26, max: 35 },
  yearly: { min: 350, max: 380 },
} as const;
// Até quantos dias depois da última cobrança ainda parece ativa: a data esperada mais uma folga.
const ACTIVE_DAYS = { monthly: 45, yearly: 395 } as const;
// O valor pode mudar até 20% em relação à cobrança mais recente (reajuste do preço).
const AMOUNT_TOLERANCE = 0.2;
export const subscriptionMinCharges = 2;
const MAX_KEY_LENGTH = 60;

/**
 * Chave que junta as cobranças da mesma assinatura: minúsculas, sem acento, só letras e números, e sem
 * as palavras que têm número (data, código da transação, parcela). "PAG*Netflix 12/11" vira
 * "pag netflix". Vazia quando não sobra nada.
 */
export function subscriptionKey(description: string): string {
  return description
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0 && !/[0-9]/.test(word))
    .join(" ")
    .slice(0, MAX_KEY_LENGTH)
    .trim();
}

function dayNumber(date: CivilDate): number {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

function frequencyOf(gap: number): "monthly" | "yearly" | null {
  for (const frequency of ["monthly", "yearly"] as const) {
    if (gap >= GAP_DAYS[frequency].min && gap <= GAP_DAYS[frequency].max) return frequency;
  }
  return null;
}

const close = (amount: number, reference: number) =>
  Math.abs(amount - reference) <= reference * AMOUNT_TOLERANCE;

function nextDateFrom(
  lastDate: CivilDate,
  frequency: "monthly" | "yearly",
  today: CivilDate,
): CivilDate {
  const rule = { frequency, interval: 1, startDate: lastDate };
  let n = 1;
  let date = nthOccurrence(rule, n);
  while (date < today) date = nthOccurrence(rule, ++n);
  return date;
}

/**
 * As possíveis assinaturas entre as cobranças recebidas, a mais recente primeiro. Cada chave dá no
 * máximo uma. Para cada chave, a sequência começa na cobrança mais recente e volta enquanto o intervalo
 * for sempre o mesmo (mês ou ano) e o valor ficar perto do mais recente.
 */
export function detectSubscriptions(
  charges: readonly DetectionCharge[],
  today: CivilDate,
): DetectedSubscription[] {
  const day = civilDateSchema.parse(today);
  const groups = new Map<string, DetectionCharge[]>();
  for (const charge of charges) {
    if (!Number.isSafeInteger(charge.amount) || charge.amount <= 0) continue;
    const key = subscriptionKey(charge.description);
    if (key === "") continue;
    groups.set(key, [...(groups.get(key) ?? []), charge]);
  }

  const found: DetectedSubscription[] = [];
  for (const [key, group] of groups) {
    const sorted = [...group].sort(
      (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
    );
    const last = sorted[0]!;
    // Só as de valor parecido com a mais recente: uma compra avulsa na mesma loja não entra na conta.
    const similar = sorted.filter((charge) => close(charge.amount, last.amount));
    let frequency: "monthly" | "yearly" | null = null;
    const run = [last];
    for (const charge of similar.slice(1)) {
      const gap = dayNumber(run[run.length - 1]!.date) - dayNumber(charge.date);
      const kind = frequencyOf(gap);
      if (kind === null || (frequency !== null && kind !== frequency)) break;
      frequency = kind;
      run.push(charge);
    }
    if (frequency === null || run.length < subscriptionMinCharges) continue;
    // Parou de cobrar faz tempo: deve ter sido cancelada.
    if (dayNumber(day) - dayNumber(last.date) > ACTIVE_DAYS[frequency]) continue;
    found.push({
      key,
      frequency,
      amount: last.amount,
      description: last.description,
      lastDate: last.date,
      nextDate: nextDateFrom(last.date, frequency, day),
      chargeIds: run.map((charge) => charge.id).reverse(),
    });
  }
  return found.sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.key.localeCompare(b.key));
}
