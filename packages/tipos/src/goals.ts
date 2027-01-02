import { z } from "zod";
import { basisPointsSchema, MAX_INPUT_CENTS, moneyCentsSchema } from "./primitives.js";

// Contrato da meta principal (RF-MET-01 a 03), usado pela API, pelo Swagger e pela web (RNF-API-07).

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Escolha o prazo no formato AAAA-MM.");
/** Centavos. */
const Cents = z.int().max(MAX_INPUT_CENTS);
const Target = Cents.min(1, "O valor do bem tem que ser maior que zero.");

/** O mesmo tipo de bem dos parceiros (M4-11). */
export const GoalKind = z.enum(["car", "motorcycle", "real_estate"]);

/** Criar a meta principal: carro, moto ou imóvel, valor e prazo desejado. */
export const CreateGoalBody = z.strictObject({
  kind: GoalKind,
  target: Target,
  /** O que já está guardado para a meta. Conta no total, mas não no ritmo. */
  initial: Cents.min(0).optional(),
  desiredMonth: Month,
});

/** Mudar a meta. `version` vem do GET (RNF-DAD-09). O que não vier continua igual. */
export const UpdateGoalBody = z.strictObject({
  version: z.int().min(1),
  kind: GoalKind.optional(),
  target: Target.optional(),
  initial: Cents.min(0).optional(),
  desiredMonth: Month.optional(),
});

/** Registrar um aporte (RF-MET-03). */
export const CreateContributionBody = z.strictObject({
  date: z.iso.date(),
  amount: Cents.min(1, "O aporte tem que ser maior que zero."),
});

export const GoalStatus = z.enum(["reached", "onTrack", "late", "noPace"]);

/** A conta do motor (M4-08): quanto juntou, quanto falta, ritmo, mês previsto e situação. */
export const GoalProgressResponse = z.object({
  saved: moneyCentsSchema,
  /** Nunca negativo. */
  remaining: moneyCentsSchema,
  /** Parte já juntada, de 0 a 10.000. */
  progress: basisPointsSchema,
  /** Média por mês. Nulo sem nenhum aporte. */
  monthlyPace: moneyCentsSchema.nullable(),
  /** AAAA-MM. Nulo se já chegou, se não há ritmo ou se passa de 600 meses. */
  predictedMonth: z.string().nullable(),
  /** Nulo quando não há previsão. */
  monthsLate: z.int().nullable(),
  status: GoalStatus,
});

export const Goal = z.object({
  id: z.uuid(),
  kind: GoalKind,
  /** Valor do bem, em centavos. */
  target: moneyCentsSchema,
  /** O que já estava guardado quando a pessoa criou a meta. */
  initial: moneyCentsSchema,
  /** Prazo desejado, AAAA-MM. */
  desiredMonth: z.string(),
  version: z.int().min(1),
  /** Dia usado na conta do progresso, em São Paulo. */
  today: z.string(),
  progress: GoalProgressResponse,
});

/** `GET /v1/goal`: nulo enquanto a pessoa não criou a meta. */
export const CurrentGoal = z.object({ goal: Goal.nullable() });

export const GoalContribution = z.object({
  id: z.uuid(),
  date: z.string(),
  amount: moneyCentsSchema,
});
export const GoalContributionList = z.object({ items: z.array(GoalContribution) });
/** O aporte registrado e a meta com o progresso novo. */
export const ContributionResult = z.object({ contribution: GoalContribution, goal: Goal });

export type GoalKind = z.infer<typeof GoalKind>;
export type CreateGoalInput = z.infer<typeof CreateGoalBody>;
export type UpdateGoalInput = z.infer<typeof UpdateGoalBody>;
export type CreateContributionInput = z.infer<typeof CreateContributionBody>;
/** `View`: como a API trata, com os centavos marcados. `Json`: como chega pelo HTTP, para a web. */
export type GoalView = z.infer<typeof Goal>;
export type GoalJson = z.input<typeof Goal>;
export type ContributionView = z.infer<typeof GoalContribution>;
export type ContributionJson = z.input<typeof GoalContribution>;
