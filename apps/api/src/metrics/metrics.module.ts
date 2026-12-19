import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";

import { ActivityInterceptor } from "../analytics/activity.interceptor";
import { AnalyticsModule } from "../analytics/analytics.module";
import { MetricsController } from "./metrics.controller";
import { MetricsService } from "./metrics.service";

/** Métricas das hipóteses (M7-05): marca quem fez uma ação no app e soma os eventos para o painel. */
@Module({
  imports: [AnalyticsModule],
  controllers: [MetricsController],
  providers: [MetricsService, { provide: APP_INTERCEPTOR, useClass: ActivityInterceptor }],
})
export class MetricsModule {}
