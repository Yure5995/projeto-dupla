import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { AlertsService } from "./alerts.service";

@ApiTags("alerts")
@Controller("alerts")
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  /** Alertas da pessoa agora: saldo previsto negativo e limites em 80% e 100% (RF-FLX-02, RF-ORC-03). */
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.alerts.list(auth.userId);
  }
}
