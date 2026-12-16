import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { SpacesModule } from "../spaces/spaces.module";
import { BudgetsController } from "./budgets.controller";
import { BudgetsService } from "./budgets.service";

/** Orçamento do mês (M3-02). As contas são do motor; aqui só se busca o que a pessoa tem e se salva. */
@Module({
  imports: [SpacesModule, AnalyticsModule],
  controllers: [BudgetsController],
  providers: [BudgetsService],
  exports: [BudgetsService],
})
export class BudgetsModule {}
