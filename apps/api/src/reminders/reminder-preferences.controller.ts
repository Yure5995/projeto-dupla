import { Body, Controller, Get, Param, Patch } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { ReminderKindDto, UpdateReminderDto } from "./reminder-preferences.schemas";
import { ReminderPreferencesService } from "./reminder-preferences.service";

@ApiTags("reminders")
@Controller("me/reminders")
export class ReminderPreferencesController {
  constructor(private readonly preferences: ReminderPreferencesService) {}

  /** Os dois lembretes, sempre na mesma ordem, e os canais que já funcionam (RF-LEM-03). */
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.preferences.list(auth.userId);
  }

  @Patch(":kind")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: ReminderKindDto,
    @Body() body: UpdateReminderDto,
  ) {
    return this.preferences.update(auth.userId, params.kind, body);
  }
}
