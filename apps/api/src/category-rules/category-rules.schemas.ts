import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { RULE_TEXTS as T } from "./category-rules.texts";

/**
 * Texto para comparar descrições: minúsculas, sem acento, e só letras e números separados por um espaço.
 * "PAG*iFood  São Paulo" vira "pag ifood sao paulo".
 */
export function normalizeDescription(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** O trecho que a regra procura na descrição. Chega como a pessoa escreveu e é guardado normalizado. */
const Pattern = z
  .string()
  .max(120)
  .transform(normalizeDescription)
  .refine((pattern) => pattern.length >= 2, { message: T.shortPattern })
  .transform((pattern) => pattern.slice(0, 60).trimEnd());

/** Criar regra (RF-LAN-11), em geral a partir de uma correção na prévia da importação. */
export const CreateRuleBody = z.strictObject({ pattern: Pattern, categoryId: z.uuid() });

export const UpdateRuleBody = z.strictObject({
  version: z.int().min(1),
  pattern: Pattern.optional(),
  categoryId: z.uuid().optional(),
});

export const RuleIdParam = z.strictObject({ id: z.uuid() });

export class CreateRuleDto extends createZodDto(CreateRuleBody) {}
export class UpdateRuleDto extends createZodDto(UpdateRuleBody) {}
export class RuleIdDto extends createZodDto(RuleIdParam) {}

export type CreateRuleInput = z.infer<typeof CreateRuleBody>;
export type UpdateRuleInput = z.infer<typeof UpdateRuleBody>;

export interface RuleView {
  id: string;
  pattern: string;
  categoryId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}
