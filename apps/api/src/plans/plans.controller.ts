import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CompareDto } from "./plans.schemas";
import { PlansService } from "./plans.service";

/** Plano de compra: o comparador (M4-03) e, depois, o plano escolhido (M4-04). */
@ApiTags("plan")
@Controller("plan")
export class PlansController {
  constructor(private readonly plans: PlansService) {}

  /**
   * Compara os caminhos para a meta com as premissas do corpo (RF-CMP-07). É POST porque leva as
   * premissas no corpo; não grava nada. Limite próprio porque cada chamada refaz a conta inteira.
   */
  @Post("compare")
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async compare(@CurrentAuth() auth: AuthContext, @Body() body: CompareDto) {
    return this.plans.compare(auth.userId, body);
  }
}
