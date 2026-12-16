import { Module } from "@nestjs/common";

import { BudgetsModule } from "../budgets/budgets.module";
import { CashFlowModule } from "../cash-flow/cash-flow.module";
import { AlertsController } from "./alerts.controller";
import { AlertsService } from "./alerts.service";

/** Alertas numa rota só (M3-03). Junta o orçamento (M3-02) e o fluxo de caixa (M3-06). */
@Module({
  imports: [BudgetsModule, CashFlowModule],
  controllers: [AlertsController],
  providers: [AlertsService],
})
export class AlertsModule {}
