import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";

@ApiTags("saúde")
@SkipThrottle()
@Controller("health")
export class SaudeController {
  /** Usado pelo monitoramento e pelo Render para saber se a API está de pé (RNF-OPE-03). */
  @Get()
  verificar(): { status: "ok" } {
    return { status: "ok" };
  }
}
