import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { AccountsController } from "./accounts.controller";
import { AccountsService } from "./accounts.service";

@Module({
  imports: [SpacesModule],
  controllers: [AccountsController],
  providers: [AccountsService],
})
export class AccountsModule {}
