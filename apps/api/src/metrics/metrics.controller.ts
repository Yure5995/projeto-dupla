import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { MetricsQueryDto } from "./metrics.schemas";
import { MetricsService } from "./metrics.service";

/**
 * Métricas das hipóteses no painel (M7-05, RF-ADM-02). Fica sob `/v1/admin`: o guarda de login exige a sessão
 * do painel com o segundo fator, e pessoa comum recebe 401. Só números agregados, nunca quem.
 */
@ApiTags("admin")
@Controller("admin/metrics")
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  get(@Query() query: MetricsQueryDto) {
    return this.metrics.report({ cohorts: query.cohorts ?? 8, months: query.months ?? 6 });
  }
}
