import { Module } from "@nestjs/common";

import { AccountDeletionService } from "./account-deletion.service";
import { AccountExporter } from "./account-export";
import { PrivacyController } from "./privacy.controller";
import { PrivacyService } from "./privacy.service";

@Module({
  controllers: [PrivacyController],
  providers: [PrivacyService, AccountExporter, AccountDeletionService],
})
export class PrivacyModule {}
