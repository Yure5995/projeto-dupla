import { Global, Module } from "@nestjs/common";

import { readEnv } from "../config/env";
import { ConsoleMailer, Mailer, MemoryMailer } from "./mailer";

@Global()
@Module({
  providers: [
    {
      provide: Mailer,
      useFactory: (): Mailer =>
        readEnv().MAIL_TRANSPORT === "memory" ? new MemoryMailer() : new ConsoleMailer(),
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
