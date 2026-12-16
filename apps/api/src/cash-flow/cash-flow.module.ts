import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { CashFlowController } from "./cash-flow.controller";
import { CashFlowService } from "./cash-flow.service";

/** Fluxo de caixa (M3-06). A conta é do motor (M3-05); aqui só se busca o que a pessoa tem. */
@Module({
  imports: [SpacesModule],
  controllers: [CashFlowController],
  providers: [CashFlowService],
  exports: [CashFlowService],
})
export class CashFlowModule {}
