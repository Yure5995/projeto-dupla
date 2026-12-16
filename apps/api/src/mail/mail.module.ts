import { Global, Module } from "@nestjs/common";

import { readEnv } from "../config/env";
import { ConsoleMailer, Mailer, MemoryMailer, ResendMailer } from "./mailer";

@Global()
@Module({
  providers: [
    {
      provide: Mailer,
      useFactory: (): Mailer => {
        const env = readEnv();
        if (env.MAIL_TRANSPORT === "memory") return new MemoryMailer();
        // O env.ts garante a chave e o remetente quando o transporte é o Resend.
        if (env.MAIL_TRANSPORT === "resend")
          return new ResendMailer(env.RESEND_API_KEY!, env.EMAIL_FROM!);
        return new ConsoleMailer();
      },
    },
  ],
  exports: [Mailer],
})
export class MailModule {}
