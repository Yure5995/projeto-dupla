import { Module } from "@nestjs/common";

import { EntriesModule } from "../entries/entries.module";
import { RecurrencesController } from "./recurrences.controller";
import { RecurrencesService } from "./recurrences.service";

/** Contas recorrentes. Registra a tarefa de gerar lançamentos no agendador único. */
@Module({
  imports: [EntriesModule],
  controllers: [RecurrencesController],
  providers: [RecurrencesService],
})
export class RecurrencesModule {}
