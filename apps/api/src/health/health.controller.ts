import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";

import { Public } from "../common/public.decorator";

@ApiTags("health")
@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  /** Usado pelo monitoramento e pelo Render para saber se a API está de pé (RNF-OPE-03). */
  @Get()
  check(): { status: "ok" } {
    return { status: "ok" };
  }
}
