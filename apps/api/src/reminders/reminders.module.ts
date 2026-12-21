import { Module } from "@nestjs/common";

import { BillRemindersService } from "./bill-reminders.service";
import { GoalRemindersService } from "./goal-reminders.service";
import { ReminderPreferencesController } from "./reminder-preferences.controller";
import { ReminderPreferencesService } from "./reminder-preferences.service";

/**
 * Lembretes (M3-14, M6-05, M6-06). Registra as tarefas no agendador único (conta a vencer e aporte da
 * meta); o e-mail sai pelo `Mailer` (D-14).
 * Cada lembrete lê o ligado, o canal e o horário de cada pessoa em `ReminderPreferencesService`.
 */
@Module({
  controllers: [ReminderPreferencesController],
  providers: [BillRemindersService, GoalRemindersService, ReminderPreferencesService],
  exports: [BillRemindersService, GoalRemindersService, ReminderPreferencesService],
})
export class RemindersModule {}
