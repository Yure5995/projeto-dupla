import { z } from "zod";

// Mesma marca do `civilDateSchema` do index.ts. Não importa de lá para evitar import circular.
const civilDateSchema = z.iso.date().brand<"CivilDate">();

// Regra de uma conta recorrente (RF-LAN-06, RNF-DAD-08). O banco guarda a regra; o motor gera as datas.
export const recurrenceFrequencySchema = z.enum(["weekly", "monthly", "yearly"]);

export const recurrenceRuleSchema = z
  .strictObject({
    frequency: recurrenceFrequencySchema,
    // A cada quantas semanas, meses ou anos.
    interval: z.number().int().min(1).max(120),
    // Primeira ocorrência. Também define o dia de referência (ex.: todo dia 31).
    startDate: civilDateSchema,
    // Última data possível, inclusive. Sem ela, a recorrência não tem fim.
    endDate: civilDateSchema.optional(),
    // Número máximo de ocorrências contadas desde a primeira.
    count: z.number().int().min(1).max(1200).optional(),
    // Dia de referência dos meses (1 a 31) quando é diferente do dia da primeira ocorrência.
    // Ex.: "todo dia 31" que foi dividida em 28 de fevereiro continua com dayOfMonth 31.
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
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return day === Math.min(rule.dayOfMonth, lastDay);
    },
    {
      message: "O dia de referência não combina com a primeira ocorrência.",
      path: ["dayOfMonth"],
    },
  );

export type RecurrenceFrequency = z.infer<typeof recurrenceFrequencySchema>;
export type RecurrenceRule = z.infer<typeof recurrenceRuleSchema>;
