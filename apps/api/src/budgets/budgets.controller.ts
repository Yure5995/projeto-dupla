import { Body, Controller, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { BudgetMonthDto, SaveBudgetDto } from "./budgets.schemas";
import { BudgetsService } from "./budgets.service";

@ApiTags("budgets")
@Controller("budgets")
export class BudgetsController {
  constructor(private readonly budgets: BudgetsService) {}

  /** Quanto ainda pode gastar no mês e cada limite com a barra (RF-ORC-01, RF-ORC-03). */
  @Get(":month")
  get(@CurrentAuth() auth: AuthContext, @Param() params: BudgetMonthDto) {
    return this.budgets.get(auth.userId, params.month);
  }

  @Put(":month")
  save(
    @CurrentAuth() auth: AuthContext,
    @Param() params: BudgetMonthDto,
    @Body() body: SaveBudgetDto,
  ) {
    return this.budgets.save(auth.userId, params.month, body);
  }

  /** Copiar o orçamento do mês anterior (RF-ORC-04). */
  @Post(":month/copy")
  @HttpCode(201)
  copy(@CurrentAuth() auth: AuthContext, @Param() params: BudgetMonthDto) {
    return this.budgets.copyPrevious(auth.userId, params.month);
  }

  /** Sugestão pela média dos 3 meses anteriores (RF-ORC-05). Não salva nada: a pessoa aceita pelo PUT. */
  @Get(":month/suggestion")
  suggestion(@CurrentAuth() auth: AuthContext, @Param() params: BudgetMonthDto) {
    return this.budgets.suggestion(auth.userId, params.month);
  }
}
