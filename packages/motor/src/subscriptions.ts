import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, MoneyCents, RecurrenceRule } from "@rumo/tipos";
import { nthOccurrence, occurrencesBetween } from "./recurrence.js";
import { roundRatio } from "./rounding.js";

// Quanto as assinaturas custam por mês e por ano (M3-27, RF-ASS-01).
//
// "Por ano" é o que a pessoa vai pagar nos próximos 12 meses, contando de hoje: as ocorrências de cada
// assinatura nesse período vezes o valor. Assim a conta respeita a data final e a quantidade de vezes, e
// o que é semanal entra com as 52 ou 53 semanas que o ano tiver. "Por mês" é o ano dividido por 12,
// arredondado para o centavo, a mesma ideia do peso por mês das recorrentes na sobra (M4-02): o que é
// anual fica espalhado em vez de cair inteiro num mês só.

export type Subscription = {
  rule: RecurrenceRule;
  // Centavos, positivo: o quanto sai a cada ocorrência.
  amount: MoneyCents;
};

export type SubscriptionCost = {
  // O que sai nos próximos 12 meses.
  yearly: MoneyCents;
  // O ano dividido por 12.
  monthly: MoneyCents;
};

export type SubscriptionTotals = SubscriptionCost & {
  // Período usado: de hoje até a véspera do mesmo dia no ano que vem.
  from: CivilDate;
  to: CivilDate;
  // Na mesma ordem da lista recebida.
  items: SubscriptionCost[];
};

function cents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

function dayBefore(date: CivilDate): CivilDate {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const previous = new Date(Date.UTC(year, month - 1, day - 1));
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  return civilDateSchema.parse(
    `${pad(previous.getUTCFullYear(), 4)}-${pad(previous.getUTCMonth() + 1, 2)}-${pad(previous.getUTCDate(), 2)}`,
  );
}

/** Total por mês e por ano das assinaturas, de cada uma e de todas juntas, a partir de `today`. */
export function subscriptionTotals(
  subscriptions: readonly Subscription[],
  today: CivilDate,
): SubscriptionTotals {
  const from = civilDateSchema.parse(today);
  // 29/02 vira 28/02 no ano seguinte, como em "todo ano".
  const to = dayBefore(nthOccurrence({ frequency: "yearly", interval: 1, startDate: from }, 1));
  let total = 0n;
  const items = subscriptions.map(({ rule, amount }) => {
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new RangeError("O valor da assinatura deve ser um inteiro positivo.");
    }
    const yearly = BigInt(occurrencesBetween(rule, from, to).length) * BigInt(amount);
    total += yearly;
    return { yearly: cents(yearly), monthly: cents(roundRatio(yearly, 12n)) };
  });
  // O total por mês sai do total do ano, para não somar arredondamentos.
  return {
    from,
    to,
    items,
    yearly: cents(total),
    monthly: cents(roundRatio(total, 12n)),
  };
}
