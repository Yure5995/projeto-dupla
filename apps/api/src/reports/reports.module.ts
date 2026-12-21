import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { MonthClosingService } from "./month-closing.service";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";

/**
 * Relatórios do mês (M3-24). As contas são do motor (M3-23); aqui se busca o que a pessoa tem, se
 * aplicam os filtros e se põem os nomes. O fechamento do mês (M3-30) registra a tarefa no agendador
 * único; o e-mail sai pelo `Mailer` (D-14).
 */
@Module({
  imports: [SpacesModule],
  controllers: [ReportsController],
  providers: [ReportsService, MonthClosingService],
  exports: [ReportsService, MonthClosingService],
})
export class ReportsModule {}
