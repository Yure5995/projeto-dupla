import { z } from "zod";

// Contrato das regras de categoria (RF-LAN-11), usado pela API, pelo Swagger e pela web (RNF-API-07).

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

/** O trecho como fica guardado na regra: normalizado e com até 60 letras. */
export const normalizePattern = (text: string) => normalizeDescription(text).slice(0, 60).trimEnd();

/** O trecho que a regra procura na descrição. Chega como a pessoa escreveu e é guardado normalizado. */
export const RulePattern = z
  .string()
  .max(120)
  .transform(normalizePattern)
  .refine((pattern) => pattern.length >= 2, "Escreva pelo menos 2 letras ou números.");

/** Criar regra, em geral a partir de uma correção na prévia da importação. */
export const CreateRuleBody = z.strictObject({ pattern: RulePattern, categoryId: z.uuid() });

/** Só o que mudou, mais a versão (RNF-DAD-09). */
export const UpdateRuleBody = z.strictObject({
  version: z.int().min(1),
  pattern: RulePattern.optional(),
  categoryId: z.uuid().optional(),
});

export const CategoryRule = z.object({
  id: z.uuid(),
  /** Guardado sem acento, em minúsculas e com um espaço entre as palavras. */
  pattern: z.string(),
  categoryId: z.uuid(),
  version: z.int().min(1),
  createdAt: z.iso.datetime(), // ISO 8601 em UTC
  updatedAt: z.iso.datetime(),
});
export const CategoryRuleList = z.object({ items: z.array(CategoryRule) });

export type CreateRuleInput = z.infer<typeof CreateRuleBody>;
export type UpdateRuleInput = z.infer<typeof UpdateRuleBody>;
export type RuleView = z.infer<typeof CategoryRule>;
export type RuleListView = z.infer<typeof CategoryRuleList>;
