import { Body, Controller, Get, Headers, Post, Res } from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { ZodResponse } from "nestjs-zod";

import { ActivityService } from "../analytics/activity.service";
import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import { idempotencyHeader, respond } from "../entries/entries.controller";
import {
  ChoosePlanDto,
  CompareDto,
  ComparisonDto,
  CurrentPlanDto,
  MonthlyIncomeDto,
  PlanDto,
} from "./plans.schemas";
import { PlansService } from "./plans.service";

/** Plano de compra: o comparador (M4-03) e o plano escolhido (M4-04). */
@ApiTags("plan")
@Controller("plan")
export class PlansController {
  constructor(
    private readonly plans: PlansService,
    private readonly idempotency: IdempotencyService,
    private readonly activity: ActivityService,
  ) {}

  /**
   * Compara os caminhos para a meta com as premissas do corpo (RF-CMP-07). É POST porque leva as
   * premissas no corpo; não grava nada. Limite próprio porque cada chamada refaz a conta inteira.
   */
  @Post("compare")
  @ZodResponse({ status: 200, type: ComparisonDto })
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async compare(@CurrentAuth() auth: AuthContext, @Body() body: CompareDto) {
    return this.plans.compare(auth.userId, body);
  }

  /** O plano escolhido agora (RF-CMP-08), ou `{ plan: null }`. */
  @Get()
  @ZodResponse({ status: 200, type: CurrentPlanDto })
  async current(@CurrentAuth() auth: AuthContext) {
    return { plan: await this.plans.current(auth.userId) };
  }

  /** Renda média por mês, para o preço em horas de trabalho (RF-IDE-60). Zero sem renda registrada. */
  @Get("income")
  @ZodResponse({ status: 200, type: MonthlyIncomeDto })
  async income(@CurrentAuth() auth: AuthContext) {
    return { monthlyIncome: await this.plans.monthlyIncome(auth.userId) };
  }

  /** Escolhe um caminho do comparador. Trocar guarda o plano anterior. */
  @Post()
  @ApiHeader(idempotencyHeader)
  @ZodResponse({ status: 201, type: PlanDto })
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async choose(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ChoosePlanDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    // A conta vem antes da transação: ela só lê, e a transação fica curta.
    const prepared = await this.plans.prepareChoice(auth.userId, body);
    const result = await this.idempotency.run(
      { userId: auth.userId, key, method: "POST", path: "/v1/plan", body },
      201,
      (tx) => this.plans.chooseInTx(tx, prepared),
    );
    if (!result.replayed) {
      const { path } = result.body.plan;
      const { previousPath } = result.body;
      await this.plans.trackChoice(path, previousPath);
      // Métrica de mudança de caminho (M7-05): quem escolheu um plano e quem já trocou de caminho, uma vez cada.
      await this.activity.markFirst(auth.userId, "plan");
      if (previousPath !== null && previousPath !== path) {
        await this.activity.markFirst(auth.userId, "path_change");
      }
    }
    return respond(res, { ...result, body: result.body.plan });
  }
}
