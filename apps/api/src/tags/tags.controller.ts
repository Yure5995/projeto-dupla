import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CreateTagDto, TagIdDto, UpdateTagDto } from "./tags.schemas";
import { TagsService } from "./tags.service";

@ApiTags("tags")
@Controller("tags")
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext) {
    return { items: await this.tags.list(auth.userId) };
  }

  @Post()
  @HttpCode(201)
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateTagDto) {
    return this.tags.create(auth.userId, body);
  }

  @Patch(":id")
  rename(@CurrentAuth() auth: AuthContext, @Param() params: TagIdDto, @Body() body: UpdateTagDto) {
    return this.tags.rename(auth.userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext, @Param() params: TagIdDto) {
    await this.tags.remove(auth.userId, params.id);
  }
}
