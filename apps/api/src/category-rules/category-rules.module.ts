import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { CategoryRulesController } from "./category-rules.controller";
import { CategoryRulesService } from "./category-rules.service";

/** Regras de categoria (M3-17). Exporta o serviço para a importação sugerir a categoria de cada linha. */
@Module({
  imports: [SpacesModule],
  controllers: [CategoryRulesController],
  providers: [CategoryRulesService],
  exports: [CategoryRulesService],
})
export class CategoryRulesModule {}
