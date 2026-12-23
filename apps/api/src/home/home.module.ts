import { Module } from "@nestjs/common";

import { AccountsModule } from "../accounts/accounts.module";
import { SpacesModule } from "../spaces/spaces.module";
import { HomeController } from "./home.controller";
import { MonthSummaryService } from "./month-summary.service";

@Module({
  imports: [AccountsModule, SpacesModule],
  controllers: [HomeController],
  providers: [MonthSummaryService],
  exports: [MonthSummaryService],
})
export class HomeModule {}
