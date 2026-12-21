import { Module } from "@nestjs/common";

import { EntriesModule } from "../entries/entries.module";
import { RecurrencesController } from "./recurrences.controller";
import { RecurrencesService } from "./recurrences.service";
import { SubscriptionSuggestionsService } from "./subscription-suggestions.service";

/** Contas recorrentes. Registra a tarefa de gerar lançamentos no agendador único. Exporta o serviço para o diagnóstico (M2-14). */
@Module({
  imports: [EntriesModule],
  controllers: [RecurrencesController],
  providers: [RecurrencesService, SubscriptionSuggestionsService],
  exports: [RecurrencesService],
})
export class RecurrencesModule {}
