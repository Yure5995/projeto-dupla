import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CreateRuleDto, RuleIdDto, UpdateRuleDto } from "./category-rules.schemas";
import { CategoryRulesService } from "./category-rules.service";

@ApiTags("category-rules")
@Controller("category-rules")
export class CategoryRulesController {
  constructor(private readonly rules: CategoryRulesService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.rules.list(auth.userId);
  }

  /** "Tudo que tiver 'iFood' é Alimentação" (RF-LAN-11). O trecho é guardado sem acento e em minúsculas. */
  @Post()
  @HttpCode(201)
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateRuleDto) {
    return this.rules.create(auth.userId, body);
  }

  @Patch(":id")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: RuleIdDto,
    @Body() body: UpdateRuleDto,
  ) {
    return this.rules.update(auth.userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext, @Param() params: RuleIdDto) {
    await this.rules.remove(auth.userId, params.id);
  }
}
