import { Module } from "@nestjs/common";

import { EntriesModule } from "../entries/entries.module";
import { SpacesModule } from "../spaces/spaces.module";
import { CardInvoicesService } from "./card-invoices.service";
import { CardPurchasesService } from "./card-purchases.service";
import { CardsController } from "./cards.controller";
import { CardsService } from "./cards.service";

/** Cartões (M2-08): a conta do tipo cartão com limite, fechamento e vencimento. Compras (M2-09) e faturas (M2-10). */
@Module({
  imports: [SpacesModule, EntriesModule],
  controllers: [CardsController],
  providers: [CardsService, CardPurchasesService, CardInvoicesService],
  exports: [CardsService],
})
export class CardsModule {}
