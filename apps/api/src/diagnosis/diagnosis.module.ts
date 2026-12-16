import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { EntriesModule } from "../entries/entries.module";
import { RecurrencesModule } from "../recurrences/recurrences.module";
import { DiagnosisController } from "./diagnosis.controller";
import { DiagnosisService } from "./diagnosis.service";

/** Diagnóstico, parte 2 (M2-14): as respostas viram contas recorrentes e dívidas. */
@Module({
  imports: [AnalyticsModule, EntriesModule, RecurrencesModule],
  controllers: [DiagnosisController],
  providers: [DiagnosisService],
})
export class DiagnosisModule {}
