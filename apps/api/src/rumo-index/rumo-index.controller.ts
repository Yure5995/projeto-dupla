import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { RumoIndexService } from "./rumo-index.service";

@ApiTags("index")
@Controller("index")
export class RumoIndexController {
  constructor(private readonly index: RumoIndexService) {}

  /**
   * Índice Rumo de hoje (RF-IND-01): a nota de 0 a 100, cada fator com o valor e o "como melhorar",
   * e o período usado; ou `notEnoughData` com o motivo. Só a própria pessoa vê.
   */
  @Get()
  get(@CurrentAuth() auth: AuthContext) {
    return this.index.get(auth.userId);
  }
}
