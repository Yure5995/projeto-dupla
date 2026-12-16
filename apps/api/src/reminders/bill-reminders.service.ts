import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { addDaysCivil, civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Mailer } from "../mail/mailer";
import { SchedulerService } from "../scheduler/scheduler.service";

export const BILL_REMINDERS_JOB = "reminders.bills";
/** O agendador confere a cada hora; cada conta é lembrada uma vez só por vencimento. */
const EVERY_MS = 60 * 60 * 1000;
/** Antes dessa hora (São Paulo), não manda: ninguém quer e-mail de conta de madrugada. */
export const SEND_FROM_HOUR = 8;
/** Lembra o que vence hoje e amanhã. */
const DAYS_AHEAD = 1;

export interface BillRemindersRun {
  /** Pessoas que receberam o e-mail. */
  emails: number;
  /** Contas lembradas. */
  bills: number;
  /** Envios que falharam e ficam para a próxima rodada. */
  failed: number;
}

function hourInSaoPaulo(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

/**
 * Lembrete de conta a vencer por e-mail (M3-14, RF-LEM-01), pelo agendador único (M2-07).
 *
 * Despesa a pagar que vence hoje ou amanhã (no vencimento; sem vencimento, na data) ganha um e-mail por
 * pessoa do espaço, juntando as contas. Compra no cartão fica de fora: quem vence é a fatura. O e-mail não
 * leva valor nem descrição, só quantas contas e o convite para abrir o app.
 *
 * Seguro para rodar duas vezes ou em duas instâncias: antes de mandar, grava a linha em `bill_reminders`
 * (índice único por lançamento e vencimento); só quem gravou manda. Se o envio falhar, a linha é apagada
 * e a próxima rodada tenta de novo. As preferências de canal e horário chegam no M6-05.
 */
@Injectable()
export class BillRemindersService implements OnModuleInit {
  private readonly logger = new Logger(BillRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({ name: BILL_REMINDERS_JOB, everyMs: EVERY_MS, run: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<BillRemindersRun> {
    const result: BillRemindersRun = { emails: 0, bills: 0, failed: 0 };
    if (hourInSaoPaulo(now) < SEND_FROM_HOUR) return result;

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
      const claimed = await this.prisma.billReminder.createManyAndReturn({
        data: bills,
        skipDuplicates: true,
        select: { id: true },
      });
      if (claimed.length === 0) continue;

      const members = await this.prisma.spaceMember.findMany({
        where: { spaceId, user: { deletedAt: null } },
        select: { user: { select: { emailCiphertext: true } } },
      });
      try {
        for (const { user } of members) {
          const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
          await this.mailer.sendBillReminder(email, claimed.length);
          result.emails += 1;
        }
        result.bills += claimed.length;
      } catch (error) {
        // Solta as contas para a próxima rodada. No log, só o tipo do erro (RNF-SEG-39).
        await this.prisma.billReminder.deleteMany({
          where: { id: { in: claimed.map((c) => c.id) } },
        });
        result.failed += 1;
        this.logger.error(
          `Lembrete de conta não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
        );
      }
    }
    return result;
  }
}
