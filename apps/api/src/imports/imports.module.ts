import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { CategoryRulesModule } from "../category-rules/category-rules.module";
import { EntriesModule } from "../entries/entries.module";
import { ImportsController } from "./imports.controller";
import { ImportsService } from "./imports.service";

/** Importação de extrato (M3-16). Os lançamentos são criados pelo serviço de lançamentos. */
@Module({
  imports: [EntriesModule, AnalyticsModule, CategoryRulesModule],
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}
