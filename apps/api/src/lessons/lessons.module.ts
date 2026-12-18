import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { LessonsController } from "./lessons.controller";
import { LessonsService } from "./lessons.service";

/** Lição concluída (M6-04). O texto e o áudio das lições ficam na web. */
@Module({
  imports: [AnalyticsModule],
  controllers: [LessonsController],
  providers: [LessonsService],
})
export class LessonsModule {}
