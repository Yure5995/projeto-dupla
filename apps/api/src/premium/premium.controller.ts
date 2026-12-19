import { Controller, Get, Put } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { PremiumService } from "./premium.service";

@ApiTags("premium")
@Controller("premium")
export class PremiumController {
  constructor(private readonly premium: PremiumService) {}

  /** Preço que o botão mostra e se a pessoa já clicou neste mês. */
  @Get()
  get(@CurrentAuth() auth: AuthContext) {
    return this.premium.get(auth.userId);
  }

  /** "Quero o Premium": só registra o interesse. Repetir no mesmo mês dá o mesmo resultado. */
  @Put("interest")
  registerInterest(@CurrentAuth() auth: AuthContext) {
    return this.premium.registerInterest(auth.userId);
  }
}
