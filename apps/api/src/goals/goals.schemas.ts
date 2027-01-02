import {
  ContributionResult,
  CreateContributionBody,
  CreateGoalBody,
  CurrentGoal,
  Goal,
  GoalContributionList,
  UpdateGoalBody,
} from "@rumo/tipos";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

// Os formatos ficam em `packages/tipos/src/goals.ts` (RNF-API-07). Aqui só as classes que o Nest usa.

export const ContributionIdParam = z.strictObject({ id: z.uuid() });

export class CreateGoalDto extends createZodDto(CreateGoalBody) {}
export class UpdateGoalDto extends createZodDto(UpdateGoalBody) {}
export class CreateContributionDto extends createZodDto(CreateContributionBody) {}
export class ContributionIdDto extends createZodDto(ContributionIdParam) {}
export class GoalDto extends createZodDto(Goal) {}
export class CurrentGoalDto extends createZodDto(CurrentGoal) {}
export class GoalContributionListDto extends createZodDto(GoalContributionList) {}
export class ContributionResultDto extends createZodDto(ContributionResult) {}
