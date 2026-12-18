import { Module } from "@nestjs/common";

import { BillRemindersService } from "./bill-reminders.service";
import { ReminderPreferencesController } from "./reminder-preferences.controller";
import { ReminderPreferencesService } from "./reminder-preferences.service";

/**
 * Lembretes (M3-14, M6-05). Registra a tarefa no agendador único; o e-mail sai pelo `Mailer` (D-14).
 * Cada lembrete lê o ligado, o canal e o horário de cada pessoa em `ReminderPreferencesService`.
 */
@Module({
  controllers: [ReminderPreferencesController],
  providers: [BillRemindersService, ReminderPreferencesService],
  exports: [BillRemindersService, ReminderPreferencesService],
})
export class RemindersModule {}
