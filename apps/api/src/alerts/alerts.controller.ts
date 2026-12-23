import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { AlertsService } from "./alerts.service";

@ApiTags("alerts")
@Controller("alerts")
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  /** Alertas da pessoa agora: saldo negativo, limites e contas fora do normal (RF-FLX-02, RF-ORC-03, RF-IDE-19). */
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.alerts.list(auth.userId);
  }
}
