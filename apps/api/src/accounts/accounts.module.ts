import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { SpacesModule } from "../spaces/spaces.module";
import { AccountsController } from "./accounts.controller";
import { AccountsService } from "./accounts.service";

@Module({
  imports: [AnalyticsModule, SpacesModule],
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}
