import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { GoalsModule } from "../goals/goals.module";
import { PlansModule } from "../plans/plans.module";
import { SpacesModule } from "../spaces/spaces.module";
import { PartnerLeadsController } from "./partner-leads.controller";
import { PartnerLeadsService } from "./partner-leads.service";

/** Encaminhamento ao parceiro (M4-12). Lê o plano e a meta pelos módulos deles, sem mexer nas tabelas. */
@Module({
  imports: [SpacesModule, AnalyticsModule, GoalsModule, PlansModule],
  controllers: [PartnerLeadsController],
  providers: [PartnerLeadsService],
})
export class PartnerLeadsModule {}
