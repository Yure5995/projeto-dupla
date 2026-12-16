import { Module } from "@nestjs/common";

import { BillRemindersService } from "./bill-reminders.service";

/** Lembretes (M3-14). Registra a tarefa no agendador único; o e-mail sai pelo `Mailer` (D-14). */
@Module({
  providers: [BillRemindersService],
  exports: [BillRemindersService],
})
export class RemindersModule {}
