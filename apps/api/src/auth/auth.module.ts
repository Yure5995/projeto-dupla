import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";

import { AdminAccessModule } from "../admin/admin-access.module";
import { AnalyticsModule } from "../analytics/analytics.module";
import { readEnv } from "../config/env";
import { AccessTokens } from "./access-tokens";
import { AUTH_LIMITS, authLimitsFromEnv } from "./auth-limits";
import { AuthController } from "./auth.controller";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import { AuthCookies } from "./cookies";
import { EmailChangeController } from "./email-change.controller";
import { EmailChangeService } from "./email-change.service";
import { MeController } from "./me.controller";
import { SessionsService } from "./sessions.service";

@Module({
  imports: [AnalyticsModule, AdminAccessModule],
  controllers: [AuthController, MeController, EmailChangeController],
  providers: [
    AuthService,
    SessionsService,
    EmailChangeService,
    { provide: AUTH_LIMITS, useFactory: authLimitsFromEnv },
    {
      provide: AccessTokens,
      useFactory: () => AccessTokens.fromBase64(readEnv().SESSION_TOKEN_KEY),
    },
    { provide: AuthCookies, useFactory: () => new AuthCookies(readEnv()) },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AuthService],
})
export class AuthModule {}
