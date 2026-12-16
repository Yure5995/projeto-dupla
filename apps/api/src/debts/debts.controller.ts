import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { DebtsService } from "./debts.service";

@ApiTags("debts")
@Controller("debts")
export class DebtsController {
  constructor(private readonly debts: DebtsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.debts.overview(auth.userId);
  }
}
