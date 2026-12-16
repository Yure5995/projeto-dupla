import { Body, Controller, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CategoryIdDto, CreateCategoryDto, UpdateCategoryDto } from "./categories.schemas";
import { CategoriesService } from "./categories.service";

@ApiTags("categories")
@Controller("categories")
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext) {
    return { items: await this.categories.list(auth.userId) };
  }

  @Post()
  @HttpCode(201)
  async create(@CurrentAuth() auth: AuthContext, @Body() body: CreateCategoryDto) {
    return this.categories.create(auth.userId, body);
  }

  @Patch(":id")
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: CategoryIdDto,
    @Body() body: UpdateCategoryDto,
  ) {
    return this.categories.update(auth.userId, params.id, body);
  }
}
