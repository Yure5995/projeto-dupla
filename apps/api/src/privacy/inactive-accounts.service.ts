import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { FieldCipher } from "../common/crypto/field-cipher";
import { readEnv } from "../config/env";
import { PrismaService } from "../database/prisma.service";
import type { Prisma, User } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { SchedulerService } from "../scheduler/scheduler.service";
import { AccountDeletionService } from "./account-deletion.service";
import { PRIVACY_TEXTS as T } from "./privacy.texts";
import { daysAfter, daysBefore, monthsBefore, RETENTION } from "./retention";

export const INACTIVE_ACCOUNTS_JOB = "privacy.inactive-accounts";
const EVERY_MS = 6 * 60 * 60_000;
const BATCH = 100;
/** Envio que falhou (ou que outra instância está fazendo) só é tentado de novo depois disto. */
const RETRY_MS = 60 * 60_000;

export interface InactiveAccountsRun {
  warned: number;
  deleted: number;
  failed: number;
}

type Db = Pick<Prisma.TransactionClient, "session" | "securityEvent">;

/**
 * Conta parada (M7-10, RNF-SEG-34): sem uso por 24 meses, com aviso por e-mail 30 dias antes.
 * Desligada por configuração até o ok do advogado (`INACTIVE_ACCOUNT_DELETION_ENABLED`).
 *
 * **Uso** é a pessoa usar o app logada: `sessions.last_used_at`, que toda chamada com login atualiza.
 * A limpeza copia esse valor para `users.last_used_at` antes de apagar a sessão. Entram também a data
 * da entrada no log de segurança e a de criação da conta; vale a mais nova de todas.
 *
 * Só apaga com as três coisas juntas: aviso enviado com sucesso há 30 dias ou mais, nenhum uso depois
 * do aviso e 24 meses sem uso. Apaga pelo mesmo caminho do pedido da própria pessoa.
 */
@Injectable()
export class InactiveAccountsService implements OnModuleInit {
  private readonly logger = new Logger(InactiveAccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly scheduler: SchedulerService,
    private readonly deletion: AccountDeletionService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({
      name: INACTIVE_ACCOUNTS_JOB,
      everyMs: EVERY_MS,
      run: () => this.run(),
    });
  }

  async run(now = new Date()): Promise<InactiveAccountsRun> {
    const result: InactiveAccountsRun = { warned: 0, deleted: 0, failed: 0 };
    if (readEnv().INACTIVE_ACCOUNT_DELETION_ENABLED !== "true") return result;

    const quietSince = this.warnCutoff(now);
    let after: string | undefined;
    for (;;) {
      const users = await this.prisma.user.findMany({
        where: {
          ...(after ? { id: { gt: after } } : {}),
          deletedAt: null,
          createdAt: { lte: quietSince },
          OR: [{ lastUsedAt: null }, { lastUsedAt: { lte: quietSince } }],
          sessions: { none: { lastUsedAt: { gt: quietSince } } },
        },
        orderBy: { id: "asc" },
        take: BATCH,
      });
      for (const user of users) {
        try {
          await this.handle(user, now, result);
        } catch (error) {
          result.failed++;
          // Só o tipo do erro: a mensagem pode citar dado da pessoa (RNF-SEG-39).
          this.logger.error(`Conta parada não tratada: ${errorName(error)}`);
        }
      }
      if (users.length < BATCH) break;
      after = users.at(-1)!.id;
    }
    if (result.warned + result.deleted + result.failed > 0) {
      this.logger.log(result, "Contas paradas.");
    }
    return result;
  }

  private async handle(user: User, now: Date, result: InactiveAccountsRun): Promise<void> {
    const lastUse = await this.lastUse(this.prisma, user);
    if (lastUse > this.warnCutoff(now)) return;
    if (!this.noticeCounts(user, lastUse, now)) {
      if (await this.warn(user, now)) result.warned++;
      return;
    }
    if (!this.isDue(user, lastUse, now)) return;
    const deleted = await this.deletion.eraseAccount(user.id, {
      claim: (tx) => this.stillDue(tx, user.id, now),
      notice: T.noticeInactivityDeleted,
      details: { reason: "inactivity" },
    });
    if (deleted) result.deleted++;
  }

  /** Último uso até aqui para já avisar: faltam 30 dias ou menos para completar os 24 meses. */
  private warnCutoff(now: Date): Date {
    return daysAfter(
      monthsBefore(now, RETENTION.inactiveAccountMonths),
      RETENTION.inactiveNoticeDays,
    );
  }

  private async lastUse(db: Db, user: User): Promise<Date> {
    const session = await db.session.findFirst({
      where: { userId: user.id },
      orderBy: { lastUsedAt: "desc" },
      select: { lastUsedAt: true },
    });
    const login = await db.securityEvent.findFirst({
      where: { userId: user.id, kind: "login_succeeded" },
      orderBy: { occurredAt: "desc" },
      select: { occurredAt: true },
    });
    const dates = [user.createdAt, user.lastUsedAt, session?.lastUsedAt, login?.occurredAt];
    return new Date(Math.max(...dates.map((date) => date?.getTime() ?? 0)));
  }

  /** O aviso vale se foi enviado, a pessoa não voltou depois dele e ele não ficou velho demais. */
  private noticeCounts(user: User, lastUse: Date, now: Date): boolean {
    const sentAt = user.inactivityNoticeSentAt;
    return (
      sentAt !== null &&
      lastUse <= sentAt &&
      sentAt >= daysBefore(now, RETENTION.inactiveNoticeExpiresDays)
    );
  }

  private isDue(user: User, lastUse: Date, now: Date): boolean {
    return (
      this.noticeCounts(user, lastUse, now) &&
      user.inactivityNoticeSentAt! <= daysBefore(now, RETENTION.inactiveNoticeDays) &&
      lastUse <= monthsBefore(now, RETENTION.inactiveAccountMonths)
    );
  }

  /**
   * Confere de novo dentro da transação que apaga, com a linha da conta travada: quem voltou entre a
   * busca e a exclusão não é apagado, e uma entrada nova espera a transação acabar.
   */
  private async stillDue(tx: Prisma.TransactionClient, userId: string, now: Date) {
    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId}::uuid FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id: userId } });
    return user !== null && this.isDue(user, await this.lastUse(tx, user), now);
  }

  /** Manda o aviso. Só fica marcado como avisado quem teve o envio aceito pelo serviço de e-mail. */
  private async warn(user: User, now: Date): Promise<boolean> {
    // Reserva antes de mandar: duas rodadas ao mesmo tempo não mandam dois e-mails.
    const claimed = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        inactivityNoticeSentAt: user.inactivityNoticeSentAt,
        OR: [
          { inactivityNoticeClaimedAt: null },
          { inactivityNoticeClaimedAt: { lte: new Date(now.getTime() - RETRY_MS) } },
        ],
      },
      data: { inactivityNoticeClaimedAt: now },
    });
    if (claimed.count === 0) return false;

    const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
    const deleteFrom = daysAfter(now, RETENTION.inactiveNoticeDays);
    await this.mailer.sendAccountNotice(email, T.noticeInactivityWarning(deleteFrom));
    await this.prisma.user.updateMany({
      where: { id: user.id },
      data: { inactivityNoticeSentAt: now },
    });
    return true;
  }
}

const errorName = (error: unknown) => (error instanceof Error ? error.name : "erro");
