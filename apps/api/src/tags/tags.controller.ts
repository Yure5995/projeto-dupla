import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CreateTagDto, TagDto, TagIdDto, TagListDto, UpdateTagDto } from "./tags.schemas";
import { TagsService } from "./tags.service";

@ApiTags("tags")
@Controller("tags")
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get()
  @ZodResponse({ status: 200, type: TagListDto })
  async list(@CurrentAuth() auth: AuthContext) {
    return { items: await this.tags.list(auth.userId) };
  }

  @Post()
  @ZodResponse({ status: 201, type: TagDto })
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateTagDto) {
    return this.tags.create(auth.userId, body);
  }

  @Patch(":id")
  @ZodResponse({ status: 200, type: TagDto })
  rename(@CurrentAuth() auth: AuthContext, @Param() params: TagIdDto, @Body() body: UpdateTagDto) {
    return this.tags.rename(auth.userId, params.id, body);
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext, @Param() params: TagIdDto) {
    await this.tags.remove(auth.userId, params.id);
  }
}
