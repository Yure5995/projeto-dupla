import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { CardsController } from "./cards.controller";
import { CardsService } from "./cards.service";

/** Cartões (M2-08): a conta do tipo cartão com limite, fechamento e vencimento. */
@Module({
  imports: [SpacesModule],
  controllers: [CardsController],
  providers: [CardsService],
  exports: [CardsService],
})
export class CardsModule {}
