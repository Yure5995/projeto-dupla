import { Module } from "@nestjs/common";

import { BudgetsModule } from "../budgets/budgets.module";
import { CashFlowModule } from "../cash-flow/cash-flow.module";
import { RecurrencesModule } from "../recurrences/recurrences.module";
import { AlertsController } from "./alerts.controller";
import { AlertsService } from "./alerts.service";

/** Alertas numa rota só (M3-03). Junta o orçamento (M3-02), o fluxo de caixa (M3-06) e as contas fora do normal (RF-IDE-19). */
@Module({
  imports: [BudgetsModule, CashFlowModule, RecurrencesModule],
  controllers: [AlertsController],
  providers: [AlertsService],
})
export class AlertsModule {}
