import { Module } from "@nestjs/common";

import { ActivityService } from "./activity.service";
import { UsageEventsService } from "./usage-events.service";

@Module({
  providers: [UsageEventsService, ActivityService],
  exports: [UsageEventsService, ActivityService],
})
export class AnalyticsModule {}
