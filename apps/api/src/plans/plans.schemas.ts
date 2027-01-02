import {
  ChoosePlanBody,
  CompareBody,
  Comparison,
  CurrentPlan,
  MonthlyIncome,
  Plan,
} from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";

// Os formatos ficam em `packages/tipos/src/plans.ts` (RNF-API-07). Aqui só as classes que o Nest usa.

export class CompareDto extends createZodDto(CompareBody) {}
export class ChoosePlanDto extends createZodDto(ChoosePlanBody) {}
export class ComparisonDto extends createZodDto(Comparison) {}
export class PlanDto extends createZodDto(Plan) {}
export class CurrentPlanDto extends createZodDto(CurrentPlan) {}
export class MonthlyIncomeDto extends createZodDto(MonthlyIncome) {}
