import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import type { IdentityConfirmation, Prisma } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { SchedulerService } from "../scheduler/scheduler.service";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { PRIVACY_TEXTS as T } from "./privacy.texts";

export const ACCOUNT_DELETION_JOB = "privacy.account-deletion";
const EVERY_MS = 10 * 60_000;
const BATCH = 20;

export interface EraseOptions {
  /** Roda dentro da transação, antes de apagar: `false` desiste sem mexer em nada. */
  claim: (tx: Prisma.TransactionClient) => Promise<boolean>;
  /** O e-mail de "foi apagada". */
  notice: string;
  /** Vai junto no log de auditoria, sem dado pessoal. */
  details?: { reason: string };
}

/**
 * Apaga as contas cuja exclusão venceu as 24 h (RNF-SEG-35, RF-CON-08), pelo agendador.
 * Segue o `DATA_REGISTRY`: o espaço em que a pessoa é a única membro some em cascata com tudo o que
 * tem dentro; num espaço com outras pessoas, sai só a participação e o id dela vira nulo; os códigos
 * de entrada saem pelo índice cego do e-mail; a linha de `users` some e leva o resto em cascata.
 * Fica só o log de auditoria, que não tem dado pessoal e é guardado por no mínimo 6 meses.
 */
@Injectable()
export class AccountDeletionService implements OnModuleInit {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly scheduler: SchedulerService,
    private readonly audit: SecurityAuditService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({
      name: ACCOUNT_DELETION_JOB,
      everyMs: EVERY_MS,
      run: () => this.run(),
    });
  }

  /** Apaga as que venceram. Uma conta com problema fica no log e não segura as outras. */
  async run(now = new Date()): Promise<number> {
    const due = await this.prisma.identityConfirmation.findMany({
      where: {
        purpose: "account_deletion",
        effectiveAt: { lte: now },
        completedAt: null,
        cancelledAt: null,
      },
      orderBy: { effectiveAt: "asc" },
      take: BATCH,
    });
    let deleted = 0;
    for (const confirmation of due) {
      try {
        if (await this.deleteAccount(confirmation)) deleted++;
      } catch (error) {
        this.logger.error(
          { err: error, confirmationId: confirmation.id },
          "Conta não apagada; tenta de novo na próxima rodada.",
        );
      }
    }
    return deleted;
  }

  private deleteAccount(confirmation: IdentityConfirmation): Promise<boolean> {
    return this.eraseAccount(confirmation.userId, {
      notice: T.noticeDeletionCompleted,
      claim: async (tx) => {
        // Marca primeiro: duas rodadas ao mesmo tempo não apagam duas vezes.
        const claimed = await tx.identityConfirmation.updateMany({
          where: { id: confirmation.id, completedAt: null, cancelledAt: null },
          data: { completedAt: new Date() },
        });
        return claimed.count > 0;
      },
    });
  }

  /**
   * O único caminho que apaga uma conta: o pedido da pessoa e a conta parada (M7-10) passam por aqui.
   */
  async eraseAccount(userId: string, { claim, notice, details }: EraseOptions): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return false;
    const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);

    const done = await this.prisma.$transaction(async (tx) => {
      if (!(await claim(tx))) return false;

      const memberships = await tx.spaceMember.findMany({
        where: { userId },
        select: { spaceId: true, space: { select: { _count: { select: { members: true } } } } },
      });
      const solo = memberships.filter((m) => m.space._count.members <= 1).map((m) => m.spaceId);
      const shared = memberships.filter((m) => m.space._count.members > 1).map((m) => m.spaceId);
      if (shared.length > 0) {
        await tx.entry.updateMany({
          where: { spaceId: { in: shared }, createdByUserId: userId },
          data: { createdByUserId: null },
        });
        await tx.auditLog.updateMany({
          where: { spaceId: { in: shared }, actorUserId: userId },
          data: { actorUserId: null },
        });
      }
      await this.deleteSpaces(tx, solo);
      await tx.loginCode.deleteMany({ where: { emailHash: user.emailHash } });
      await tx.user.delete({ where: { id: userId } });
      await this.audit.record(
        {
          kind: "account_deleted",
          userId,
          details: { spacesDeleted: solo.length, spacesLeft: shared.length, ...details },
        },
        tx,
      );
      return true;
    });
    if (!done) return false;
    try {
      await this.mailer.sendAccountNotice(email, notice);
    } catch (error) {
      this.logger.error({ err: error }, "Aviso de conta apagada não enviado.");
    }
    return true;
  }

  /**
   * Apaga os espaços com tudo dentro. Algumas ligações são "sem ação" de propósito (não deixam apagar
   * uma conta ou categoria em uso), então os filhos saem antes, na ordem; o resto vai em cascata.
   */
  private async deleteSpaces(tx: Prisma.TransactionClient, spaceIds: string[]): Promise<void> {
    if (spaceIds.length === 0) return;
    const inSpace = { spaceId: { in: spaceIds } };
    await tx.movement.deleteMany({ where: { entry: inSpace } });
    await tx.entryCategory.deleteMany({ where: { entry: inSpace } });
    await tx.importedItem.deleteMany({ where: { import: inSpace } });
    await tx.entry.deleteMany({ where: inSpace });
    await tx.budgetLimit.deleteMany({ where: { budget: inSpace } });
    await tx.recurrence.deleteMany({ where: inSpace });
    await tx.installmentPurchase.deleteMany({ where: inSpace });
    await tx.categoryRule.deleteMany({ where: inSpace });
    await tx.category.deleteMany({ where: { ...inSpace, parentId: { not: null } } });
    await tx.category.deleteMany({ where: inSpace });
    await tx.space.deleteMany({ where: { id: { in: spaceIds } } });
  }
}
