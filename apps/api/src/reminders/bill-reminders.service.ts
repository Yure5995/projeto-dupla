import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { addDaysCivil, civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Mailer } from "../mail/mailer";
import { SchedulerService } from "../scheduler/scheduler.service";
import { isReminderDue, ReminderPreferencesService } from "./reminder-preferences.service";

export const BILL_REMINDERS_JOB = "reminders.bills";
/** O agendador confere a cada hora; cada conta é lembrada uma vez só por vencimento e pessoa. */
const EVERY_MS = 60 * 60 * 1000;
/** Lembra o que vence hoje e amanhã. */
const DAYS_AHEAD = 1;

export interface BillRemindersRun {
  /** Pessoas que receberam o e-mail. */
  emails: number;
  /** Contas lembradas, somando as de cada pessoa. */
  bills: number;
  /** Envios que falharam e ficam para a próxima rodada. */
  failed: number;
}

/**
 * Lembrete de conta a vencer por e-mail (M3-14, RF-LEM-01), pelo agendador único (M2-07).
 *
 * Despesa a pagar que vence hoje ou amanhã (no vencimento; sem vencimento, na data) ganha um e-mail por
 * pessoa do espaço, juntando as contas. Compra no cartão fica de fora: quem vence é a fatura. O e-mail não
 * leva valor nem descrição, só quantas contas e o convite para abrir o app.
 *
 * Cada pessoa recebe só se o lembrete de conta estiver ligado, no canal e a partir da hora que ela
 * escolheu (M6-05; sem escolha, e-mail a partir das 8h). Lembrete desligado não manda nada.
 *
 * Seguro para rodar duas vezes ou em duas instâncias: antes de mandar, grava as linhas em `bill_reminders`
 * (índice único por lançamento, vencimento e pessoa); só quem gravou manda. Se o envio falhar, as linhas
 * daquela pessoa são apagadas e a próxima rodada tenta de novo só para ela; a falha aparece nas preferências
 * até um envio dar certo (M6-06).
 */
@Injectable()
export class BillRemindersService implements OnModuleInit {
  private readonly logger = new Logger(BillRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly scheduler: SchedulerService,
    private readonly preferences: ReminderPreferencesService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({ name: BILL_REMINDERS_JOB, everyMs: EVERY_MS, run: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<BillRemindersRun> {
    const result: BillRemindersRun = { emails: 0, bills: 0, failed: 0 };

    const today = todayInSaoPaulo(now);
    const from = civilDateToDb(today);
    const until = civilDateToDb(addDaysCivil(today, DAYS_AHEAD));
    const rows = await this.prisma.entry.findMany({
      where: {
        deletedAt: null,
        paid: false,
        kind: "expense",
        space: { deletedAt: null },
        movements: { every: { invoiceId: null } },
        OR: [
          { dueOn: { gte: from, lte: until } },
          { dueOn: null, date: { gte: from, lte: until } },
        ],
      },
      select: { id: true, spaceId: true, date: true, dueOn: true },
    });

    const bySpace = new Map<string, { entryId: string; dueOn: Date }[]>();
    for (const row of rows) {
      const list = bySpace.get(row.spaceId) ?? [];
      list.push({ entryId: row.id, dueOn: civilDateToDb(dbToCivilDate(row.dueOn ?? row.date)) });
      bySpace.set(row.spaceId, list);
    }

    for (const [spaceId, bills] of bySpace) {
      const members = await this.prisma.spaceMember.findMany({
        where: { spaceId, user: { deletedAt: null } },
        select: { userId: true, user: { select: { emailCiphertext: true } } },
      });
      const settings = await this.preferences.settingsFor(
        "bill",
        members.map((m) => m.userId),
      );

      for (const { userId, user } of members) {
        const mine = settings.get(userId);
        // Desligado ou antes da hora dela: nada é gravado, então a pessoa recebe na rodada certa.
        // O canal hoje é sempre e-mail; quando o WhatsApp entrar (M5-10, M6-07), escolher o envio aqui.
        if (!mine || !isReminderDue(mine, now)) continue;

        const claimed = await this.prisma.billReminder.createManyAndReturn({
          data: bills.map((bill) => ({ ...bill, userId })),
          skipDuplicates: true,
          select: { id: true },
        });
        if (claimed.length === 0) continue;

        let sent = false;
        try {
          const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
          await this.mailer.sendBillReminder(email, claimed.length);
          sent = true;
          result.emails += 1;
          result.bills += claimed.length;
        } catch (error) {
          // Solta as contas desta pessoa para a próxima rodada e deixa a falha à vista nas preferências
          // (M6-06). No log, só o tipo do erro (RNF-SEG-39).
          await this.prisma.billReminder.deleteMany({
            where: { id: { in: claimed.map((c) => c.id) } },
          });
          await this.preferences.recordFailure(userId, "bill", now);
          result.failed += 1;
          this.logger.error(
            `Lembrete de conta não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
          );
        }
        // Fora do try: um erro aqui não pode soltar as contas de um e-mail que já saiu.
        if (sent) await this.preferences.clearFailure(userId, "bill");
      }
    }
    return result;
  }
}
