import { Body, Controller, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import {
  CreateNetWorthItemDto,
  NetWorthItemIdDto,
  UpdateNetWorthItemDto,
} from "./net-worth.schemas";
import { NetWorthService } from "./net-worth.service";

@ApiTags("net-worth")
@Controller("net-worth")
export class NetWorthController {
  constructor(private readonly netWorth: NetWorthService) {}

  @Get()
  overview(@CurrentAuth() auth: AuthContext) {
    return this.netWorth.overview(auth.userId);
  }

  /** Quanto tempo a reserva aguenta sem renda (RF-IDE-78). */
  @Get("runway")
  runway(@CurrentAuth() auth: AuthContext) {
    return this.netWorth.runway(auth.userId);
  }

  @Post("items")
  @HttpCode(201)
  create(@CurrentAuth() auth: AuthContext, @Body() body: CreateNetWorthItemDto) {
    return this.netWorth.create(auth.userId, body);
  }

  @Patch("items/:id")
  update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: NetWorthItemIdDto,
    @Body() body: UpdateNetWorthItemDto,
  ) {
    return this.netWorth.update(auth.userId, params.id, body);
  }
}
