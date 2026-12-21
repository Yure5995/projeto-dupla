import { Body, Controller, Get, HttpCode, Param, Post, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";

import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { CreatePartnerLeadDto, PartnerLeadIdDto } from "./partner-leads.schemas";
import { PartnerLeadsService } from "./partner-leads.service";

/** Encaminhamento ao parceiro (M4-12): ver o que vai, autorizar, acompanhar e revogar. */
@ApiTags("partner-leads")
@Controller("partner-leads")
export class PartnerLeadsController {
  constructor(private readonly leads: PartnerLeadsService) {}

  /** Quem recebeu meus dados (RNF-SEG-33). */
  @Get()
  async list(@CurrentAuth() auth: AuthContext) {
    return { items: await this.leads.list(auth.userId) };
  }

  /** O que iria para o parceiro do plano escolhido, com o texto do aceite (RF-PAR-02). */
  @Get("preview")
  async preview(@CurrentAuth() auth: AuthContext) {
    return this.leads.preview(auth.userId);
  }

  /** Autoriza e manda. 201 quando o e-mail saiu agora; 200 quando o pedido já existia. */
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreatePartnerLeadDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { lead, created } = await this.leads.create(auth.userId, body);
    res.status(created ? 201 : 200);
    return lead;
  }

  @Post(":id/revoke")
  @HttpCode(200)
  async revoke(@CurrentAuth() auth: AuthContext, @Param() params: PartnerLeadIdDto) {
    return this.leads.revoke(auth.userId, params.id);
  }
}
