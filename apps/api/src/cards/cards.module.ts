import { Module } from "@nestjs/common";

import { EntriesModule } from "../entries/entries.module";
import { SpacesModule } from "../spaces/spaces.module";
import { CardPurchasesService } from "./card-purchases.service";
import { CardsController } from "./cards.controller";
import { CardsService } from "./cards.service";

/** Cartões (M2-08): a conta do tipo cartão com limite, fechamento e vencimento. Compras no cartão (M2-09). */
@Module({
  imports: [SpacesModule, EntriesModule],
  controllers: [CardsController],
  providers: [CardsService, CardPurchasesService],
  exports: [CardsService],
})
export class CardsModule {}
