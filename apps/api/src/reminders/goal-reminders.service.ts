import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { addMonthsCivil, civilDateToDb, todayInSaoPaulo } from "../common/civil-date";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Mailer } from "../mail/mailer";
import { SchedulerService } from "../scheduler/scheduler.service";
import { isReminderDue, ReminderPreferencesService } from "./reminder-preferences.service";

export const GOAL_REMINDERS_JOB = "reminders.goals";
/** O agendador confere a cada hora; cada pessoa recebe no máximo um lembrete por meta e por mês. */
const EVERY_MS = 60 * 60 * 1000;
/**
 * O lembrete do mês só começa no dia 10 (São Paulo): até lá a maioria já recebeu o salário (o 5º dia útil
 * cai no máximo no dia 9) e teve tempo de fazer o aporte sem ser lembrada.
 */
export const GOAL_REMINDER_FROM_DAY = 10;

export interface GoalRemindersRun {
  /** Pessoas que receberam o e-mail. */
  emails: number;
  /** Envios que falharam e ficam para a próxima rodada. */
  failed: number;
}

/**
 * Lembrete de aporte da meta por e-mail (M6-06, RF-LEM-02), pelo agendador único (M2-07).
 *
 * A meta do espaço (M4-09) está com o aporte do mês pendente quando, a partir do dia 10, ainda não tem
 * nenhum aporte com data no mês (São Paulo). Ficam de fora a meta criada neste mês (o que estava guardado
 * já entrou nela) e a meta já alcançada (o guardado mais os aportes chegam ao valor do bem). Cada pessoa
 * do espaço recebe um e-mail por mês, no canal e a partir da hora das preferências dela (M6-05); desligado
 * não manda nada. O e-mail não leva valor: só o convite para abrir o app.
 *
 * Seguro para rodar duas vezes ou em duas instâncias, como o lembrete de conta (M3-14): antes de mandar,
 * grava a linha em `goal_reminders` (índice único por meta, mês e pessoa); só quem gravou manda. Se o envio
 * falhar, a linha é apagada, a próxima rodada tenta de novo e a falha aparece nas preferências até um envio
 * dar certo.
 */
@Injectable()
export class GoalRemindersService implements OnModuleInit {
  private readonly logger = new Logger(GoalRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly scheduler: SchedulerService,
    private readonly preferences: ReminderPreferencesService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({ name: GOAL_REMINDERS_JOB, everyMs: EVERY_MS, run: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<GoalRemindersRun> {
    const result: GoalRemindersRun = { emails: 0, failed: 0 };

    const today = todayInSaoPaulo(now);
    if (Number(today.slice(8, 10)) < GOAL_REMINDER_FROM_DAY) return result;
    const month = today.slice(0, 7);
    const monthStart = civilDateToDb(`${month}-01`);
    const nextMonthStart = civilDateToDb(addMonthsCivil(`${month}-01`, 1));

    const goals = await this.prisma.goal.findMany({
      where: {
        space: { deletedAt: null },
        contributions: { none: { date: { gte: monthStart, lt: nextMonthStart } } },
      },
      select: { id: true, spaceId: true, target: true, initial: true, createdAt: true },
    });
    const pending = goals.filter((goal) => todayInSaoPaulo(goal.createdAt).slice(0, 7) < month);
    if (pending.length === 0) return result;

    const sums = await this.prisma.goalContribution.groupBy({
      by: ["goalId"],
      where: { goalId: { in: pending.map((goal) => goal.id) } },
      _sum: { amount: true },
    });
    const saved = new Map(sums.map((row) => [row.goalId, row._sum.amount ?? 0n]));

    for (const goal of pending) {
      if (goal.initial + (saved.get(goal.id) ?? 0n) >= goal.target) continue;

      const members = await this.prisma.spaceMember.findMany({
        where: { spaceId: goal.spaceId, user: { deletedAt: null } },
        select: { userId: true, user: { select: { emailCiphertext: true } } },
      });
      const settings = await this.preferences.settingsFor(
        "goal_contribution",
        members.map((m) => m.userId),
      );

      for (const { userId, user } of members) {
        const mine = settings.get(userId);
        // Desligado ou antes da hora dela: nada é gravado, então a pessoa recebe na rodada certa.
        // O canal hoje é sempre e-mail; quando o WhatsApp entrar (M5-10, M6-07), escolher o envio aqui.
        if (!mine || !isReminderDue(mine, now)) continue;

        const claimed = await this.prisma.goalReminder.createManyAndReturn({
          data: [{ goalId: goal.id, month, userId }],
          skipDuplicates: true,
          select: { id: true },
        });
        if (claimed.length === 0) continue;

        let sent = false;
        try {
          const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
          await this.mailer.sendGoalReminder(email);
          sent = true;
          result.emails += 1;
        } catch (error) {
          // Solta o mês desta pessoa para a próxima rodada e deixa a falha à vista nas preferências.
          // No log, só o tipo do erro (RNF-SEG-39).
          await this.prisma.goalReminder.deleteMany({
            where: { id: { in: claimed.map((c) => c.id) } },
          });
          await this.preferences.recordFailure(userId, "goal_contribution", now);
          result.failed += 1;
          this.logger.error(
            `Lembrete de aporte não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
          );
        }
        // Fora do try: um erro aqui não pode soltar o mês de um e-mail que já saiu.
        if (sent) await this.preferences.clearFailure(userId, "goal_contribution");
      }
    }
    return result;
  }
}
