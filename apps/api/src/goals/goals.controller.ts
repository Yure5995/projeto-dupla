import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Res,
} from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import { idempotencyHeader, respond } from "../entries/entries.controller";
import {
  ContributionIdDto,
  ContributionResultDto,
  CreateContributionDto,
  CreateGoalDto,
  CurrentGoalDto,
  GoalContributionListDto,
  GoalDto,
  UpdateGoalDto,
} from "./goals.schemas";
import { GoalsService } from "./goals.service";

/** Meta principal (RF-MET-01 a 03). Uma por espaço, por isso `/v1/goal` no singular. */
@ApiTags("goal")
@Controller("goal")
export class GoalsController {
  constructor(
    private readonly goals: GoalsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  @Get()
  @ZodResponse({ status: 200, type: CurrentGoalDto })
  async get(@CurrentAuth() auth: AuthContext) {
    return { goal: await this.goals.get(auth.userId) };
  }

  @Post()
  @ZodResponse({ status: 201, type: GoalDto })
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateGoalDto) {
    return this.goals.create(auth.userId, body);
  }

  @Patch()
  @ZodResponse({ status: 200, type: GoalDto })
  update(@CurrentAuth() auth: AuthContext, @Body() body: UpdateGoalDto) {
    return this.goals.update(auth.userId, body);
  }

  @Delete()
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext) {
    await this.goals.remove(auth.userId);
  }

  @Get("contributions")
  @ZodResponse({ status: 200, type: GoalContributionListDto })
  async contributions(@CurrentAuth() auth: AuthContext) {
    return { items: await this.goals.listContributions(auth.userId) };
  }

  @Post("contributions")
  @ApiHeader(idempotencyHeader)
  @ZodResponse({ status: 201, type: ContributionResultDto })
  async contribute(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateContributionDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.goals.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      { userId: auth.userId, key, method: "POST", path: "/v1/goal/contributions", body },
      201,
      (tx) => this.goals.addContributionInTx(tx, spaceId, body),
    );
    return respond(res, result);
  }

  @Delete("contributions/:id")
  @HttpCode(204)
  async removeContribution(@CurrentAuth() auth: AuthContext, @Param() params: ContributionIdDto) {
    await this.goals.removeContribution(auth.userId, params.id);
  }
}
