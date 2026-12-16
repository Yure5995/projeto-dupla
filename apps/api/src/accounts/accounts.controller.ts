import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import {
  AccountIdDto,
  CreateAccountDto,
  ListAccountsDto,
  UpdateAccountDto,
} from "./accounts.schemas";
import { AccountsService } from "./accounts.service";

@ApiTags("accounts")
@Controller("accounts")
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  async list(@CurrentAuth() auth: AuthContext, @Query() query: ListAccountsDto) {
    return this.accounts.list(auth.userId, query.includeArchived === "true");
  }

  @Post()
  @HttpCode(201)
  async create(@CurrentAuth() auth: AuthContext, @Body() body: CreateAccountDto) {
    return this.accounts.create(auth.userId, body);
  }

  @Patch(":id")
  async update(
    @CurrentAuth() auth: AuthContext,
    @Param() params: AccountIdDto,
    @Body() body: UpdateAccountDto,
  ) {
    return this.accounts.update(auth.userId, params.id, body);
  }
}
