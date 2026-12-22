import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import {
  CategoryRuleDto,
  CategoryRuleListDto,
  CreateRuleDto,
  RuleIdDto,
  UpdateRuleDto,
} from "./category-rules.schemas";
import { CategoryRulesService } from "./category-rules.service";

@ApiTags("category-rules")
@Controller("category-rules")
export class CategoryRulesController {
  constructor(private readonly rules: CategoryRulesService) {}

  @Get()
  @ZodResponse({ status: 200, type: CategoryRuleListDto })
  list(@CurrentAuth() auth: AuthContext) {
    return this.rules.list(auth.userId);
  }

  /** "Tudo que tiver 'iFood' é Alimentação" (RF-LAN-11). O trecho é guardado sem acento e em minúsculas. */
  @Post()
  @ZodResponse({ status: 201, type: CategoryRuleDto })
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateRuleDto) {
    return this.rules.create(auth.userId, body);
  }

  @Patch(":id")
  @ZodResponse({ status: 200, type: CategoryRuleDto })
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
