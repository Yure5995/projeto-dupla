import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CardIdDto, CreateCardDto, ListCardsDto, UpdateCardDto } from "./cards.schemas";
import { CardsService } from "./cards.service";

@ApiTags("cards")
@Controller("cards")
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext, @Query() query: ListCardsDto) {
    return this.cards.list(auth.userId, query.includeArchived === "true");
  }

  @Post()
  @HttpCode(201)
  async create(@CurrentAuth() auth: AuthContext, @Body() body: CreateCardDto) {
    return this.cards.create(auth.userId, body);
  }

  @Patch(":id")
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: CardIdDto,
    @Body() body: UpdateCardDto,
  ) {
    return this.cards.update(auth.userId, params.id, body);
  }
}
