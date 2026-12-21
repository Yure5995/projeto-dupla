import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { SpacesModule } from "../spaces/spaces.module";
import { NetWorthController } from "./net-worth.controller";
import { NetWorthService } from "./net-worth.service";

@Module({
  imports: [AnalyticsModule, SpacesModule],
  controllers: [NetWorthController],
  providers: [NetWorthService],
})
export class NetWorthModule {}
