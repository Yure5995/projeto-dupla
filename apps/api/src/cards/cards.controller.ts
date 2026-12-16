import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { ApiHeader, ApiTags } from "@nestjs/swagger";
import { ZodValidationPipe } from "nestjs-zod";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { IdempotencyService } from "../common/idempotency.service";
import { idempotencyHeader, respond } from "../entries/entries.controller";
import { CardInvoicesService } from "./card-invoices.service";
import { CardPurchasesService } from "./card-purchases.service";
import {
  CardIdDto,
  CreateCardDto,
  CreatePurchaseDto,
  ListCardsDto,
  ListInvoicesDto,
  InvoiceParamDto,
  SettleInvoiceBody,
  type InvoiceSettlement,
  UpdateCardDto,
} from "./cards.schemas";
import { CardsService } from "./cards.service";

@ApiTags("cards")
@Controller("cards")
export class CardsController {
  constructor(
    private readonly cards: CardsService,
    private readonly purchases: CardPurchasesService,
    private readonly invoices: CardInvoicesService,
    private readonly idempotency: IdempotencyService,
  ) {}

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

  /** Faturas: fechadas sem pagar, a atual e as próximas, e o limite disponível (M2-10). */
  @Get(":id/invoices")
  async listInvoices(
    @CurrentAuth() auth: AuthContext,
    @Param() params: CardIdDto,
    @Query() query: ListInvoicesDto,
  ) {
    return this.invoices.list(auth.userId, params.id, query.count ?? 3);
  }

  @Post(":id/invoices/:month/settlements")
  @ApiHeader(idempotencyHeader)
  async settleInvoice(
    @CurrentAuth() auth: AuthContext,
    @Param() params: InvoiceParamDto,
    @Body(new ZodValidationPipe(SettleInvoiceBody)) body: InvoiceSettlement,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.cards.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      {
        userId: auth.userId,
        key,
        method: "POST",
        path: `/v1/cards/${params.id}/invoices/${params.month}/settlements`,
        body,
      },
      201,
      (tx) => this.invoices.settleInTx(tx, spaceId, auth.userId, params.id, params.month, body),
    );
    return respond(res, result);
  }

  /** Compra no cartão, à vista ou parcelada (M2-09). Mesma chave de idempotência, mesma compra. */
  @Post(":id/purchases")
  @ApiHeader(idempotencyHeader)
  async purchase(
    @CurrentAuth() auth: AuthContext,
    @Param() params: CardIdDto,
    @Body() body: CreatePurchaseDto,
    @Headers("idempotency-key") key: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const spaceId = await this.cards.spaceOf(auth.userId);
    const result = await this.idempotency.run(
      {
        userId: auth.userId,
        key,
        method: "POST",
        path: `/v1/cards/${params.id}/purchases`,
        body,
      },
      201,
      (tx) => this.purchases.createInTx(tx, spaceId, auth.userId, params.id, body),
    );
    return respond(res, result);
  }
}
