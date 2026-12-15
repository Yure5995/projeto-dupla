import { Module } from "@nestjs/common";

import { AUTH_LIMITS, authLimitsFromEnv } from "./auth-limits";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";

@Module({
  controllers: [AuthController],
  providers: [AuthService, { provide: AUTH_LIMITS, useFactory: authLimitsFromEnv }],
})
export class AuthModule {}
