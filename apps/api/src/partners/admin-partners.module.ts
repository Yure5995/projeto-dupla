import { Module } from "@nestjs/common";

import { AnalyticsModule } from "../analytics/analytics.module";
import { UsageEventsService } from "../analytics/usage-events.service";
import { readEnv } from "../config/env";
import { PrismaService } from "../database/prisma.service";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { AdminPartnersController } from "./admin-partners.controller";
import { AdminPartnersService } from "./admin-partners.service";

/** Encaminhamentos e parceiros no painel (M7-07). Mexe só nas tabelas de parceiros e encaminhamentos. */
@Module({
  imports: [AnalyticsModule],
  controllers: [AdminPartnersController],
  providers: [
    {
      provide: AdminPartnersService,
      inject: [PrismaService, SecurityAuditService, UsageEventsService],
      useFactory: (prisma: PrismaService, audit: SecurityAuditService, usage: UsageEventsService) =>
        new AdminPartnersService(prisma, audit, usage, {
          production: readEnv().NODE_ENV === "production",
        }),
    },
  ],
})
export class AdminPartnersModule {}
