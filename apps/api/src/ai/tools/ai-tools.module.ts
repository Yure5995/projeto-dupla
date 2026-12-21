import { Module } from "@nestjs/common";

import { AccountsModule } from "../../accounts/accounts.module";
import { BudgetsModule } from "../../budgets/budgets.module";
import { CashFlowModule } from "../../cash-flow/cash-flow.module";
import { DebtsModule } from "../../debts/debts.module";
import { HomeModule } from "../../home/home.module";
import { PlansModule } from "../../plans/plans.module";
import { AiToolbox } from "./ai-toolbox";
import { ReadTools } from "./read-tools";

/**
 * Ferramentas do assistente (M5-03). Exporta a `AiToolbox`: a conversa (M5-04) lê a lista e roda as
 * funções; outra área (ex.: M5-07) importa este módulo e registra as suas no `onModuleInit`.
 */
@Module({
  imports: [AccountsModule, BudgetsModule, CashFlowModule, DebtsModule, HomeModule, PlansModule],
  providers: [AiToolbox, ReadTools],
  exports: [AiToolbox],
})
export class AiToolsModule {}
