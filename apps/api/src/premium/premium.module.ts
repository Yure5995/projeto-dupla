import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { PremiumController } from "./premium.controller";
import { PremiumService } from "./premium.service";

/** Teste do Premium (M6-11). Os textos (promessa e agradecimento) ficam na web. */
@Module({
  imports: [AnalyticsModule],
  controllers: [PremiumController],
  providers: [PremiumService],
})
export class PremiumModule {}
