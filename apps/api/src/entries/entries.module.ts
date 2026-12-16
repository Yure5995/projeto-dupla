import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { IdempotencyService } from "../common/idempotency.service";
import { SpacesModule } from "../spaces/spaces.module";
import { TagsModule } from "../tags/tags.module";
import { CalendarController } from "./calendar.controller";
import { EntriesController } from "./entries.controller";
import { EntriesService } from "./entries.service";
import { AdjustmentsController, TransfersController } from "./transfers.controller";

/** Lançamentos, transferências e ajustes de saldo. Exporta o serviço para a área do cartão (M2-09) criar a compra com a fatura. */
@Module({
  imports: [AnalyticsModule, SpacesModule, TagsModule],
  controllers: [EntriesController, TransfersController, AdjustmentsController, CalendarController],
  providers: [EntriesService, IdempotencyService],
  exports: [EntriesService, IdempotencyService],
})
export class EntriesModule {}
