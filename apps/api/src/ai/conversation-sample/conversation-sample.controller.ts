import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { type AdminContext, CurrentAdmin } from "../../admin/admin-route";
import { ROUTE_LIMITS } from "../../common/throttle-limits";
import { ConversationSampleService } from "./conversation-sample.service";

/**
 * Amostra de conversas da IA no painel (M7-09, RF-ADM-05). O endereço `admin/...` já exige a sessão do painel com
 * segundo fator (M7-02). Cada chamada sorteia de novo e grava na auditoria.
 */
@ApiTags("admin")
@Controller("admin")
export class ConversationSampleController {
  constructor(private readonly service: ConversationSampleService) {}

  @Get("conversation-sample")
  @Throttle({ default: ROUTE_LIMITS.export })
  draw(@CurrentAdmin() admin: AdminContext) {
    return this.service.draw(admin.userId);
  }
}
