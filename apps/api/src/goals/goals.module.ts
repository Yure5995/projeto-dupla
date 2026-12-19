import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { EntriesModule } from "../entries/entries.module";
import { SpacesModule } from "../spaces/spaces.module";
import { GoalsController } from "./goals.controller";
import { GoalsService } from "./goals.service";

/**
 * Meta e aportes (M4-09). Usa o IdempotencyService que o EntriesModule exporta, como cartões e
 * recorrências. Exporta o serviço para o comparador (M4-03) ler a meta.
 */
@Module({
  imports: [SpacesModule, AnalyticsModule, EntriesModule],
  controllers: [GoalsController],
  providers: [GoalsService],
  exports: [GoalsService],
})
export class GoalsModule {}
