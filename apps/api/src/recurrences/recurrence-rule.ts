import { z } from "zod";

// CÓPIA da regra de recorrência do Oman (M1-04, PR #69: `packages/tipos/src/recurrence.ts` e
// `packages/motor/src/recurrence.ts`), sem mudar o comportamento. A API ainda não depende de
// `@rumo/motor`, que não está na main. Quando o #69 entrar, troque este arquivo pelo import do pacote
// e apague a cópia; os testes de `recurrences.test.ts` continuam valendo.
//
// Cada ocorrência é calculada a partir da primeira, nunca da anterior. Assim, "todo dia 31" cai em
// 28/29 de fevereiro e 30 de abril, mas volta para 31 em maio, sem ir "escorregando" o dia.

const civilDateSchema = z.iso.date();
type CivilDate = string;

export const recurrenceFrequencySchema = z.enum(["weekly", "monthly", "yearly"]);

export const recurrenceRuleSchema = z
  .strictObject({
    frequency: recurrenceFrequencySchema,
    interval: z.number().int().min(1).max(120),
    startDate: civilDateSchema,
    endDate: civilDateSchema.optional(),
    count: z.number().int().min(1).max(1200).optional(),
    dayOfMonth: z.number().int().min(1).max(31).optional(),
  })
  .refine((rule) => !rule.endDate || rule.endDate >= rule.startDate, {
    message: "A data final não pode ser antes da primeira ocorrência.",
    path: ["endDate"],
  })
  .refine(
    (rule) => {
      if (rule.dayOfMonth === undefined) return true;
      if (rule.frequency === "weekly") return false;
      const [year, month, day] = rule.startDate.split("-").map(Number) as [number, number, number];
      return day === Math.min(rule.dayOfMonth, daysInMonth(year, month));
    },
    {
      message: "O dia de referência não combina com a primeira ocorrência.",
      path: ["dayOfMonth"],
    },
  );

export type RecurrenceFrequency = z.infer<typeof recurrenceFrequencySchema>;
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>;

type DateParts = { year: number; month: number; day: number };

export const maxOccurrencesPerQuery = 1200;

function parse(date: CivilDate): DateParts {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return { year, month, day };
}

function format({ year, month, day }: DateParts): CivilDate {
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addMonths(start: DateParts, months: number, referenceDay: number): DateParts {
  const index = start.year * 12 + (start.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(referenceDay, daysInMonth(year, month)) };
}

function addDays(start: DateParts, days: number): DateParts {
  const date = new Date(Date.UTC(start.year, start.month - 1, start.day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function nthOccurrence(rule: RecurrenceRule, n: number): CivilDate {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("n deve ser um inteiro >= 0.");
  const start = parse(rule.startDate);
  const step = n * rule.interval;
  const referenceDay = rule.dayOfMonth ?? start.day;
  switch (rule.frequency) {
    case "weekly":
      return format(addDays(start, step * 7));
    case "monthly":
      return format(addMonths(start, step, referenceDay));
    case "yearly":
      return format(addMonths(start, step * 12, referenceDay));
  }
}

function firstIndexFrom(rule: RecurrenceRule, from: CivilDate): number {
  const start = parse(rule.startDate);
  const target = parse(from);
  let steps: number;
  if (rule.frequency === "weekly") {
    const days =
      (Date.UTC(target.year, target.month - 1, target.day) -
        Date.UTC(start.year, start.month - 1, start.day)) /
      86_400_000;
    steps = Math.floor(days / (7 * rule.interval));
  } else {
    const months = (target.year - start.year) * 12 + (target.month - start.month);
    steps = Math.floor(months / (rule.interval * (rule.frequency === "yearly" ? 12 : 1)));
  }
  return Math.max(0, steps - 1);
}

export function occurrencesBetween(
  input: RecurrenceRule,
  from: CivilDate,
  to: CivilDate,
): CivilDate[] {
  const rule = recurrenceRuleSchema.parse(input);
  if (to < from) return [];
  const last = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const result: CivilDate[] = [];
  for (let n = firstIndexFrom(rule, from); rule.count === undefined || n < rule.count; n += 1) {
    const date = nthOccurrence(rule, n);
    if (date > last) break;
    if (date >= from) {
      if (result.length === maxOccurrencesPerQuery) {
        throw new RangeError(
          `Período longo demais: mais de ${maxOccurrencesPerQuery} ocorrências.`,
        );
      }
      result.push(date);
    }
  }
  return result;
}

export function splitRecurrence(
  input: RecurrenceRule,
  from: CivilDate,
): { before: RecurrenceRule | null; after: RecurrenceRule } {
  const rule = recurrenceRuleSchema.parse(input);
  let index = firstIndexFrom(rule, from);
  while (nthOccurrence(rule, index) < from) index += 1;
  if (nthOccurrence(rule, index) !== from) {
    throw new RangeError("A data informada não é uma ocorrência desta recorrência.");
  }
  if (rule.endDate && from > rule.endDate) throw new RangeError("A data está depois do fim.");
  if (rule.count !== undefined && index >= rule.count) {
    throw new RangeError("A data está depois da última ocorrência.");
  }
  const remaining = rule.count === undefined ? undefined : rule.count - index;
  const after: RecurrenceRule = { ...rule, startDate: from };
  if (rule.frequency !== "weekly") after.dayOfMonth = rule.dayOfMonth ?? parse(rule.startDate).day;
  if (remaining !== undefined) after.count = remaining;
  if (index === 0) return { before: null, after };
  const before: RecurrenceRule = {
    frequency: rule.frequency,
    interval: rule.interval,
    startDate: rule.startDate,
    count: index,
    ...(rule.dayOfMonth === undefined ? {} : { dayOfMonth: rule.dayOfMonth }),
  };
  return { before, after };
}
