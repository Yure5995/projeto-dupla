import { Module } from "@nestjs/common";

import { SpacesService } from "./spaces.service";

/** Espaço da pessoa, usado por todas as áreas do controle (categorias, contas, lançamentos). */
@Module({
  providers: [SpacesService],
  exports: [SpacesService],
})
export class SpacesModule {}
