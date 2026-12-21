import { Body, Controller, Get, Param, Patch, Post, Put, Query, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { ZodValidationPipe } from "nestjs-zod";

import { type AdminContext, CurrentAdmin } from "../admin/admin-route";
import {
  AdminIdDto,
  AdminTerms,
  type AdminTermsInput,
  ChangeLeadStatusDto,
  CreatePartnerBody,
  type CreatePartnerInput,
  ListAdminLeadsDto,
  UpdatePartnerDto,
} from "./admin-partners.schemas";
import { AdminPartnersService } from "./admin-partners.service";

/**
 * Encaminhamentos e parceiros no painel (M7-07, RF-ADM-03 e 04). O endereço `admin/...` já exige a sessão do
 * painel com segundo fator e mascara e-mail e nome de pessoa na resposta (M7-02). A tela é o M7-08.
 */
@ApiTags("admin")
@Controller("admin")
export class AdminPartnersController {
  constructor(private readonly service: AdminPartnersService) {}

  @Get("partner-leads")
  listLeads(@CurrentAdmin() admin: AdminContext, @Query() query: ListAdminLeadsDto) {
    return this.service.listLeads(admin.userId, query);
  }

  @Patch("partner-leads/:id")
  changeLeadStatus(
    @CurrentAdmin() admin: AdminContext,
    @Param() params: AdminIdDto,
    @Body() body: ChangeLeadStatusDto,
  ) {
    return this.service.changeLeadStatus(admin.userId, params.id, body.status);
  }

  @Get("partners")
  async listPartners() {
    return { items: await this.service.listPartners() };
  }

  @Post("partners")
  createPartner(
    @CurrentAdmin() admin: AdminContext,
    @Body(new ZodValidationPipe(CreatePartnerBody)) body: CreatePartnerInput,
  ) {
    return this.service.createPartner(admin.userId, body);
  }

  @Patch("partners/:id")
  updatePartner(
    @CurrentAdmin() admin: AdminContext,
    @Param() params: AdminIdDto,
    @Body() body: UpdatePartnerDto,
  ) {
    return this.service.updatePartner(admin.userId, params.id, body);
  }

  /** 201 quando entrou uma linha nova; 200 quando corrigiu uma futura ou já estava igual. */
  @Put("partners/:id/terms")
  async saveTerms(
    @CurrentAdmin() admin: AdminContext,
    @Param() params: AdminIdDto,
    @Body(new ZodValidationPipe(AdminTerms)) body: AdminTermsInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { partner, created } = await this.service.saveTerms(admin.userId, params.id, body);
    res.status(created ? 201 : 200);
    return partner;
  }
}
