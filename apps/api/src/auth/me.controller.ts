import { Controller, Get } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "./auth.guard";
import { AuthErrors } from "./auth.errors";
import { AuthService } from "./auth.service";
import type { AuthContext } from "./sessions.service";

@ApiTags("auth")
@Controller("me")
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  async me(@CurrentAuth() auth: AuthContext) {
    const user = await this.auth.findUser(auth.userId);
    if (!user) throw AuthErrors.unauthenticated();
    return user;
  }
}
