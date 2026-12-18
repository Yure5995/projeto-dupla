import { Controller, Delete, Get, HttpCode, Param, Put } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { LessonDto } from "./lessons.schemas";
import { LessonsService } from "./lessons.service";

@ApiTags("lessons")
@Controller("lessons")
export class LessonsController {
  constructor(private readonly lessons: LessonsService) {}

  /** As 5 lições, sempre na mesma ordem, com a data em que a pessoa concluiu cada uma (RF-EDU-03). */
  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.lessons.list(auth.userId);
  }

  @Put(":lesson/completion")
  complete(@CurrentAuth() auth: AuthContext, @Param() params: LessonDto) {
    return this.lessons.complete(auth.userId, params.lesson);
  }

  @Delete(":lesson/completion")
  @HttpCode(204)
  async uncomplete(@CurrentAuth() auth: AuthContext, @Param() params: LessonDto) {
    await this.lessons.uncomplete(auth.userId, params.lesson);
  }
}
