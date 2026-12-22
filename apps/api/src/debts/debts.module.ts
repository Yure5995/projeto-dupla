import { Module } from "@nestjs/common";
import { SpacesModule } from "../spaces/spaces.module";
import { DebtsController } from "./debts.controller";
import { DebtsService } from "./debts.service";

@Module({
  imports: [SpacesModule],
  controllers: [DebtsController],
  providers: [DebtsService],
  exports: [DebtsService],
})
export class DebtsModule {}
