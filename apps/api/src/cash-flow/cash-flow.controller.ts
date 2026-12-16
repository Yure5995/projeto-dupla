import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CashFlowQueryDto } from "./cash-flow.schemas";
import { CashFlowService } from "./cash-flow.service";

@ApiTags("cash-flow")
@Controller("cash-flow")
export class CashFlowController {
  constructor(private readonly cashFlow: CashFlowService) {}

  /** Saldo previsto dia a dia e o primeiro dia negativo (RF-FLX-01, RF-FLX-02, RF-FLX-04). */
  @Get()
  get(@CurrentAuth() auth: AuthContext, @Query() query: CashFlowQueryDto) {
    return this.cashFlow.forecast(auth.userId, query.days);
  }
}
