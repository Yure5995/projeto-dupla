import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { UpdateProfileDto } from "./profile.schemas";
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
}
