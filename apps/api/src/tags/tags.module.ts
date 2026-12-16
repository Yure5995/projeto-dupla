import { Module } from "@nestjs/common";

import { SpacesModule } from "../spaces/spaces.module";
import { TagsController } from "./tags.controller";
import { TagsService } from "./tags.service";

/** Tags livres (RF-LAN-09). Exporta o serviço para os lançamentos conferirem as tags que recebem. */
@Module({
  imports: [SpacesModule],
  controllers: [TagsController],
  providers: [TagsService],
  exports: [TagsService],
})
export class TagsModule {}
