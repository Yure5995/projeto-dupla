import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { EntriesModule } from "../entries/entries.module";
import { GoalsModule } from "../goals/goals.module";
import { SpacesModule } from "../spaces/spaces.module";
import { PlansController } from "./plans.controller";
import { PlansService } from "./plans.service";

/**
 * Comparador (M4-03) e plano escolhido (M4-04). Lê a meta pelo GoalsModule e os parceiros direto do
 * banco, sem escrever neles. Usa o IdempotencyService que o EntriesModule exporta.
 */
@Module({
  imports: [SpacesModule, AnalyticsModule, GoalsModule, EntriesModule],
  controllers: [PlansController],
  providers: [PlansService],
  exports: [PlansService],
})
export class PlansModule {}
