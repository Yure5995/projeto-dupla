import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";

import { AuthModule } from "../auth/auth.module";
import { readEnv } from "../config/env";
import { AdminAccessModule } from "./admin-access.module";
import { AdminAuthService } from "./admin-auth.service";
import { AdminCookie } from "./admin-cookie";
import { AdminController } from "./admin.controller";
import { AdminResponseInterceptor } from "./masking";
import { RevealService } from "./reveal.service";

@Module({
  imports: [AuthModule, AdminAccessModule],
  controllers: [AdminController],
  providers: [
    AdminAuthService,
    RevealService,
    { provide: AdminCookie, useFactory: () => new AdminCookie(readEnv()) },
    { provide: APP_INTERCEPTOR, useClass: AdminResponseInterceptor },
  ],
})
export class AdminModule {}
