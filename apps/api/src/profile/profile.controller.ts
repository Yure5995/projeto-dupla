import { Body, Controller, Get, HttpCode, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { ROUTE_LIMITS } from "../common/throttle-limits";
import { SetCpfDto, UpdateProfileDto } from "./profile.schemas";
import { ProfileService } from "./profile.service";

@ApiTags("profile")
@Controller("me/profile")
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  get(@CurrentAuth() auth: AuthContext) {
    return this.profile.get(auth.userId);
  }

  @Patch()
  update(@CurrentAuth() auth: AuthContext, @Body() body: UpdateProfileDto) {
    return this.profile.update(auth.userId, body);
  }

  /** CPF de quem criou a conta antes do M2-24. Só uma vez: depois de informado, não muda por aqui. */
  @Post("cpf")
  @HttpCode(200)
  @Throttle({ default: ROUTE_LIMITS.verifyCode })
  setCpf(@CurrentAuth() auth: AuthContext, @Body() body: SetCpfDto) {
    return this.profile.setCpf(auth.userId, body.cpf);
  }
}
