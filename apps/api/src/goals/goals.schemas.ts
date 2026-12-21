import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { GOAL_TEXTS as T } from "./goals.texts";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, T.invalidMonth);
/** Centavos. */
const Cents = z.int().max(999_999_999_999);
const Kind = z.enum(["car", "motorcycle", "real_estate"]);

/** Criar a meta principal (RF-MET-01): carro, moto ou imóvel, valor e prazo desejado. */
export const CreateGoalBody = z.strictObject({
  kind: Kind,
  target: Cents.min(1, T.invalidTarget),
  /** O que já está guardado para a meta. Conta no total, mas não no ritmo. */
  initial: Cents.min(0).optional(),
  desiredMonth: Month,
});

/** Mudar a meta. `version` vem do GET (RNF-DAD-09). O que não vier continua igual. */
export const UpdateGoalBody = z.strictObject({
  version: z.int().min(1),
  kind: Kind.optional(),
  target: Cents.min(1, T.invalidTarget).optional(),
  initial: Cents.min(0).optional(),
  desiredMonth: Month.optional(),
});

/** Registrar um aporte (RF-MET-03). */
export const CreateContributionBody = z.strictObject({
  date: z.iso.date(),
  amount: Cents.min(1, T.invalidAmount),
});

export const ContributionIdParam = z.strictObject({ id: z.uuid() });

export class CreateGoalDto extends createZodDto(CreateGoalBody) {}
export class UpdateGoalDto extends createZodDto(UpdateGoalBody) {}
export class CreateContributionDto extends createZodDto(CreateContributionBody) {}
export class ContributionIdDto extends createZodDto(ContributionIdParam) {}
