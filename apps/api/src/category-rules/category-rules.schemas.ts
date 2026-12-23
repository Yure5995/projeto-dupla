import { CategoryRule, CategoryRuleList, CreateRuleBody, UpdateRuleBody } from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

// Os formatos ficam em `packages/tipos/src/category-rules.ts` (RNF-API-07). Aqui só as classes que o Nest usa.

/** O assistente também compara textos com ela. */
export { normalizeDescription } from "@rumo/tipos";

export const RuleIdParam = z.strictObject({ id: z.uuid() });

export class CreateRuleDto extends createZodDto(CreateRuleBody) {}
export class UpdateRuleDto extends createZodDto(UpdateRuleBody) {}
export class RuleIdDto extends createZodDto(RuleIdParam) {}
export class CategoryRuleDto extends createZodDto(CategoryRule) {}
export class CategoryRuleListDto extends createZodDto(CategoryRuleList) {}
