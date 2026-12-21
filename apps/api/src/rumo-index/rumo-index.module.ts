import { Module } from "@nestjs/common";

import { BudgetsModule } from "../budgets/budgets.module";
import { CashFlowModule } from "../cash-flow/cash-flow.module";
import { GoalsModule } from "../goals/goals.module";
import { SpacesModule } from "../spaces/spaces.module";
import { RumoIndexController } from "./rumo-index.controller";
import { RumoIndexService } from "./rumo-index.service";

/** Índice Rumo (M6-09). A conta é do motor (M6-08); aqui só se busca o que a pessoa tem. */
@Module({
  imports: [SpacesModule, BudgetsModule, CashFlowModule, GoalsModule],
  controllers: [RumoIndexController],
  providers: [RumoIndexService],
})
export class RumoIndexModule {}
