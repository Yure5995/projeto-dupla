import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";

/**
 * Relatórios do mês (M3-24). As contas são do motor (M3-23); aqui se busca o que a pessoa tem, se
 * aplicam os filtros e se põem os nomes.
 */
@Module({
  imports: [SpacesModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
