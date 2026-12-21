import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { GoalsModule } from "../goals/goals.module";
import { SpacesModule } from "../spaces/spaces.module";
import { PlansController } from "./plans.controller";
import { PlansService } from "./plans.service";

/** Comparador (M4-03). Lê a meta pelo GoalsModule e os parceiros direto do banco, sem escrever neles. */
@Module({
  imports: [SpacesModule, AnalyticsModule, GoalsModule],
  controllers: [PlansController],
  providers: [PlansService],
})
export class PlansModule {}
