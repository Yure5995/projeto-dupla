import { Module } from "@nestjs/common";

import { AccountDeletionService } from "./account-deletion.service";
import { AccountExporter } from "./account-export";
import { DataRetentionService } from "./data-retention.service";
import { InactiveAccountsService } from "./inactive-accounts.service";
import { PrivacyController } from "./privacy.controller";
import { PrivacyService } from "./privacy.service";

@Module({
  controllers: [PrivacyController],
  providers: [
    PrivacyService,
    AccountExporter,
    AccountDeletionService,
    DataRetentionService,
    InactiveAccountsService,
  ],
})
export class PrivacyModule {}
