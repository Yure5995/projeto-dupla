import { Module } from "@nestjs/common";

import { UsageEventsService } from "./usage-events.service";

@Module({
  providers: [UsageEventsService],
  exports: [UsageEventsService],
})
export class AnalyticsModule {}
