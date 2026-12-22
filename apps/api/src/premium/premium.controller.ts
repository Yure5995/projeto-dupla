import { Body, Controller, Get, Put } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { PremiumInterestDto } from "./premium.schemas";
import { PremiumService } from "./premium.service";

@ApiTags("premium")
@Controller("premium")
export class PremiumController {
  constructor(private readonly premium: PremiumService) {}

  /** Os planos com o preço e se a pessoa já escolheu um neste mês. */
  @Get()
  get(@CurrentAuth() auth: AuthContext) {
    return this.premium.get(auth.userId);
  }

  /** Diz qual plano a pessoa quer: só registra o interesse. No mesmo mês, só a primeira escolha conta. */
  @Put("interest")
  registerInterest(@CurrentAuth() auth: AuthContext, @Body() body: PremiumInterestDto) {
    return this.premium.registerInterest(auth.userId, body.plan);
  }
}
