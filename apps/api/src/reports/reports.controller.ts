import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { MonthClosingService } from "./month-closing.service";
import { ReportMonthDto, ReportQueryDto } from "./reports.schemas";
import { ReportsService } from "./reports.service";

@ApiTags("reports")
@Controller("reports")
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly closings: MonthClosingService,
  ) {}

  /**
   * Fechamento do mês (RF-REL-05): quanto entrou, saiu, sobrou e onde mais gastou, com as frases prontas.
   * O e-mail do dia 1 só avisa; o resumo é este. Sem filtros.
   */
  @Get(":month/closing")
  closing(@CurrentAuth() auth: AuthContext, @Param() params: ReportMonthDto) {
    return this.closings.closing(auth.userId, params.month);
  }

  /**
   * Os relatórios do mês: gastos por categoria, entradas e saídas dos últimos 12 meses, o mês contra a
   * média dos anteriores e os maiores gastos (RF-REL-01 a 04), com filtros (RF-REL-06).
   */
  @Get(":month")
  get(
    @CurrentAuth() auth: AuthContext,
    @Param() params: ReportMonthDto,
    @Query() query: ReportQueryDto,
  ) {
    return this.reports.monthly(auth.userId, params.month, {
      accountIds: query.accountId ?? [],
      cardIds: query.cardId ?? [],
      categoryIds: query.categoryId ?? [],
      tagIds: query.tagId ?? [],
    });
  }
}
