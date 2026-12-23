import { Module } from "@nestjs/common";

import { EntriesModule } from "../entries/entries.module";
import { RecurrencesController } from "./recurrences.controller";
import { RecurrencesService } from "./recurrences.service";
import { SubscriptionSuggestionsService } from "./subscription-suggestions.service";
import { UnusualBillsService } from "./unusual-bills.service";

/** Contas recorrentes. Registra a tarefa de gerar lançamentos no agendador único. Exporta para o diagnóstico (M2-14) e para os alertas (RF-IDE-19). */
@Module({
  imports: [EntriesModule],
  controllers: [RecurrencesController],
  providers: [RecurrencesService, SubscriptionSuggestionsService, UnusualBillsService],
  exports: [RecurrencesService, UnusualBillsService],
})
export class RecurrencesModule {}
