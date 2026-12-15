import { randomInt, timingSafeEqual } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";

import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { AuthErrors } from "./auth.errors";
import { EMAIL_CONTEXT, MAX_ATTEMPTS } from "./auth.service";
import { AUTH_TEXTS as T } from "./auth.texts";

export const EMAIL_CHANGE_CODE_TTL_SECONDS = 600;
export const EMAIL_CHANGE_WAIT_MS = 24 * 3_600_000;
const RESEND_MS = 60_000;
const MAX_REQUESTS_PER_DAY = 5;
const DAY_MS = 86_400_000;
const CODE_CONTEXT = "email_changes.code";
/** Trocas vencidas aplicadas por chamada. Sem agendador ainda (RNF-DAD-13), elas são aplicadas quando alguém usa a API. */
const APPLY_BATCH = 50;

export interface EmailChangeView {
  newEmail: string;
  status: "awaiting_codes" | "scheduled";
  effectiveAt: string | null;
}

const when = (date: Date) =>
  date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });

/**
 * Troca de e-mail, que é o jeito de recuperar o acesso (RF-CON-03, RNF-SEG-19).
 * 1) Logada, a pessoa pede a troca e recebe um código no e-mail antigo e outro no novo.
 * 2) Com os dois códigos certos, a troca fica marcada para 24 h depois, com aviso nos dois e-mails.
 * 3) Até lá, qualquer aparelho da conta pode cancelar. Quem perdeu o e-mail antigo fala com o suporte.
 */
@Injectable()
export class EmailChangeService {
  private readonly logger = new Logger(EmailChangeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
  ) {}

  async request(userId: string, newEmail: string): Promise<{ expiresInSeconds: number }> {
    await this.applyDue();
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const newEmailHash = this.cipher.blindIndex(newEmail, EMAIL_CONTEXT);
    if (Buffer.from(newEmailHash).equals(Buffer.from(user.emailHash))) throw AuthErrors.sameEmail();

    const now = new Date();
    const recent = await this.prisma.emailChange.findMany({
      where: { userId, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
      orderBy: { createdAt: "desc" },
    });
    if (recent.some((c) => c.confirmedAt && !c.completedAt && !c.cancelledAt && !c.failedReason)) {
      throw AuthErrors.emailChangePending();
    }
    const last = recent[0];
    if (last) {
      const wait = RESEND_MS - (now.getTime() - last.createdAt.getTime());
      if (wait > 0) throw AuthErrors.tooManyRequests(Math.ceil(wait / 1000));
    }
    if (recent.length >= MAX_REQUESTS_PER_DAY) throw AuthErrors.tooManyRequests(3600);

    if (
      await this.prisma.user.findUnique({
        where: { emailHash: newEmailHash },
        select: { id: true },
      })
    ) {
      throw AuthErrors.emailInUse();
    }

    const oldEmail = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
    const oldCode = this.newCode();
    const newCode = this.newCode();
    const change = await this.prisma.$transaction(async (tx) => {
      // Um pedido novo aposenta o que ainda esperava os códigos.
      await tx.emailChange.updateMany({
        where: { userId, confirmedAt: null, cancelledAt: null },
        data: { cancelledAt: now },
      });
      const created = await tx.emailChange.create({
        data: {
          userId,
          newEmailCiphertext: this.cipher.encrypt(newEmail, EMAIL_CONTEXT),
          newEmailHash,
          // O hash leva o id do pedido, que só existe depois do create: grava um provisório e troca em seguida.
          oldCodeHash: new Uint8Array(32),
          newCodeHash: new Uint8Array(32),
          codesExpireAt: new Date(now.getTime() + EMAIL_CHANGE_CODE_TTL_SECONDS * 1000),
        },
      });
      return tx.emailChange.update({
        where: { id: created.id },
        data: {
          oldCodeHash: this.hashCode(created.id, "old", oldCode),
          newCodeHash: this.hashCode(created.id, "new", newCode),
        },
      });
    });

    await this.mailer.sendLoginCode(oldEmail, oldCode);
    await this.mailer.sendLoginCode(newEmail, newCode);
    this.logger.log({ changeId: change.id }, "Troca de e-mail pedida.");
    return { expiresInSeconds: EMAIL_CHANGE_CODE_TTL_SECONDS };
  }

  async confirm(
    userId: string,
    oldCode: string,
    newCode: string,
  ): Promise<{ effectiveAt: string }> {
    const now = new Date();
    const change = await this.prisma.emailChange.findFirst({
      where: { userId, confirmedAt: null, cancelledAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!change) throw AuthErrors.emailChangeNotFound();
    if (change.attempts >= MAX_ATTEMPTS) throw AuthErrors.tooManyAttempts();
    if (change.codesExpireAt <= now) throw AuthErrors.codeExpired();

    const oldOk = this.same(change.oldCodeHash, this.hashCode(change.id, "old", oldCode));
    const newOk = this.same(change.newCodeHash, this.hashCode(change.id, "new", newCode));
    if (!oldOk || !newOk) {
      const updated = await this.prisma.emailChange.update({
        where: { id: change.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      throw updated.attempts >= MAX_ATTEMPTS
        ? AuthErrors.tooManyAttempts()
        : AuthErrors.invalidCode();
    }

    const effectiveAt = new Date(now.getTime() + EMAIL_CHANGE_WAIT_MS);
    const marked = await this.prisma.emailChange.updateMany({
      where: { id: change.id, confirmedAt: null, cancelledAt: null },
      data: { confirmedAt: now, effectiveAt },
    });
    if (marked.count === 0) throw AuthErrors.emailChangeNotFound();

    const { oldEmail, newEmail } = await this.emails(change.userId, change.newEmailCiphertext);
    const message = T.noticeEmailChangeScheduled(newEmail, when(effectiveAt));
    await this.mailer.sendAccountNotice(oldEmail, message);
    await this.mailer.sendAccountNotice(newEmail, message);
    return { effectiveAt: effectiveAt.toISOString() };
  }

  async current(userId: string): Promise<EmailChangeView | null> {
    await this.applyDue();
    const now = new Date();
    const change = await this.prisma.emailChange.findFirst({
      where: {
        userId,
        cancelledAt: null,
        completedAt: null,
        failedReason: null,
        OR: [{ confirmedAt: { not: null } }, { codesExpireAt: { gt: now } }],
      },
      orderBy: { createdAt: "desc" },
    });
    if (!change) return null;
    return {
      newEmail: this.cipher.decrypt(change.newEmailCiphertext, EMAIL_CONTEXT),
      status: change.confirmedAt ? "scheduled" : "awaiting_codes",
      effectiveAt: change.effectiveAt?.toISOString() ?? null,
    };
  }

  /** Cancela a troca em andamento. Avisa os dois e-mails se ela já estava marcada. */
  async cancel(userId: string): Promise<void> {
    await this.applyDue();
    const open = await this.prisma.emailChange.findMany({
      where: { userId, cancelledAt: null, completedAt: null, failedReason: null },
    });
    if (open.length === 0) throw AuthErrors.emailChangeNotFound();
    await this.prisma.emailChange.updateMany({
      where: { id: { in: open.map((c) => c.id) }, cancelledAt: null, completedAt: null },
      data: { cancelledAt: new Date() },
    });
    const scheduled = open.find((c) => c.confirmedAt);
    if (scheduled) {
      const { oldEmail, newEmail } = await this.emails(userId, scheduled.newEmailCiphertext);
      await this.mailer.sendAccountNotice(oldEmail, T.noticeEmailChangeCancelled);
      await this.mailer.sendAccountNotice(newEmail, T.noticeEmailChangeCancelled);
    }
  }

  /** Aplica as trocas cujas 24 h já passaram. Chamado no login e nas rotas da conta. */
  async applyDue(): Promise<void> {
    const due = await this.prisma.emailChange.findMany({
      where: {
        effectiveAt: { lte: new Date() },
        completedAt: null,
        cancelledAt: null,
        failedReason: null,
      },
      take: APPLY_BATCH,
      orderBy: { effectiveAt: "asc" },
    });
    for (const change of due) {
      const { oldEmail, newEmail } = await this.emails(change.userId, change.newEmailCiphertext);
      try {
        await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.emailChange.updateMany({
            where: { id: change.id, completedAt: null, cancelledAt: null, failedReason: null },
            data: { completedAt: new Date() },
          });
          if (claimed.count === 0) throw new AlreadyHandled();
          await tx.user.update({
            where: { id: change.userId },
            data: {
              emailCiphertext: change.newEmailCiphertext,
              emailHash: change.newEmailHash,
              version: { increment: 1 },
            },
          });
        });
        await this.mailer.sendAccountNotice(oldEmail, T.noticeEmailChangeCompleted(newEmail));
        await this.mailer.sendAccountNotice(newEmail, T.noticeEmailChangeCompleted(newEmail));
      } catch (error) {
        if (error instanceof AlreadyHandled) continue;
        // O e-mail novo virou conta de outra pessoa durante a espera: não troca e avisa.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          await this.prisma.emailChange.update({
            where: { id: change.id },
            data: { failedReason: "email_in_use" },
          });
          await this.mailer.sendAccountNotice(oldEmail, T.noticeEmailChangeFailed);
          continue;
        }
        throw error;
      }
    }
  }

  private async emails(userId: string, newEmailCiphertext: Uint8Array) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return {
      oldEmail: this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT),
      newEmail: this.cipher.decrypt(newEmailCiphertext, EMAIL_CONTEXT),
    };
  }

  private newCode() {
    return randomInt(0, 1_000_000).toString().padStart(6, "0");
  }

  private hashCode(changeId: string, which: "old" | "new", code: string) {
    return this.cipher.blindIndex(`${changeId}:${which}:${code}`, CODE_CONTEXT);
  }

  private same(a: Uint8Array, b: Uint8Array) {
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

class AlreadyHandled extends Error {}
