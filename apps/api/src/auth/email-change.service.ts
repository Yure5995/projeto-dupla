import { randomInt, timingSafeEqual } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";

import { type Bytes, FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { type EmailChange, Prisma } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { AuthErrors } from "./auth.errors";
import { EMAIL_CONTEXT, MAX_ATTEMPTS } from "./auth.constants";
import { AUTH_TEXTS as T } from "./auth.texts";

export const EMAIL_CHANGE_CODE_TTL_SECONDS = 600;
export const EMAIL_CHANGE_WAIT_MS = 24 * 3_600_000;
const RESEND_MS = 60_000;
const MAX_REQUESTS_PER_DAY = 5;
const DAY_MS = 86_400_000;
const CODE_CONTEXT = "email_changes.code";
/** Pedido em que um dos e-mails não saiu: não vale e não conta na espera de 60 s, só no limite do dia. */
const NOT_SENT = "email_not_sent";
/** Trocas vencidas aplicadas por chamada (no máximo uma por conta, na prática). */
const APPLY_BATCH = 5;

/** De quem aplicar as trocas vencidas: da conta, ou da conta que tem (ou vai ter) este e-mail. */
export type ApplyScope = { userId: string } | { emailHash: Bytes };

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
    private readonly audit: SecurityAuditService,
  ) {}

  /**
   * Pede a troca. Responde igual exista ou não conta com o e-mail novo (RNF-SEG-17):
   * se já existir, o e-mail novo recebe só um aviso, sem código, e a troca nunca se confirma.
   */
  async request(userId: string, newEmail: string): Promise<{ expiresInSeconds: number }> {
    await this.applyDue({ userId });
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
    const last = recent.find((c) => c.failedReason !== NOT_SENT);
    if (last) {
      const wait = RESEND_MS - (now.getTime() - last.createdAt.getTime());
      if (wait > 0) throw AuthErrors.tooManyRequests(Math.ceil(wait / 1000));
    }
    if (recent.length >= MAX_REQUESTS_PER_DAY) throw AuthErrors.tooManyRequests(3600);

    const inUse = await this.prisma.user.findUnique({
      where: { emailHash: newEmailHash },
      select: { id: true },
    });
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
      await this.audit.record(
        {
          kind: "contact_change_requested",
          userId,
          details: { contact: "email", changeId: created.id },
        },
        tx,
      );
      return tx.emailChange.update({
        where: { id: created.id },
        data: {
          oldCodeHash: this.hashCode(created.id, "old", oldCode),
          // E-mail novo que já tem conta: o código dele nunca é enviado, então a troca não se confirma.
          newCodeHash: this.hashCode(
            created.id,
            "new",
            inUse ? this.newCode() + ":unsent" : newCode,
          ),
        },
      });
    });

    try {
      await this.mailer.sendEmailChangeCode(oldEmail, oldCode, newEmail);
      if (inUse) await this.mailer.sendAccountNotice(newEmail, T.noticeEmailAlreadyHasAccount);
      else await this.mailer.sendEmailChangeCode(newEmail, newCode, newEmail);
    } catch (error) {
      // No log, só o tipo do erro: nada da pessoa (RNF-SEG-39). A resposta é a mesma nos dois casos.
      this.logger.error(
        `Código da troca de e-mail não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
      );
      await this.prisma.emailChange.updateMany({
        where: { id: change.id, confirmedAt: null, cancelledAt: null },
        data: { cancelledAt: new Date(), failedReason: NOT_SENT },
      });
      throw AuthErrors.codeNotSent();
    }
    this.logger.log({ changeId: change.id }, "Troca de e-mail pedida.");
    return { expiresInSeconds: EMAIL_CHANGE_CODE_TTL_SECONDS };
  }

  async confirm(
    userId: string,
    sessionId: string,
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
    await this.prisma.$transaction(async (tx) => {
      const marked = await tx.emailChange.updateMany({
        where: { id: change.id, confirmedAt: null, cancelledAt: null },
        data: { confirmedAt: now, effectiveAt, confirmedSessionId: sessionId },
      });
      if (marked.count === 0) throw AuthErrors.emailChangeNotFound();
      await this.audit.record(
        {
          kind: "contact_change_confirmed",
          userId: change.userId,
          details: { contact: "email", changeId: change.id },
        },
        tx,
      );
    });

    const { oldEmail, newEmail } = await this.emails(change.userId, change.newEmailCiphertext);
    const message = T.noticeEmailChangeScheduled(newEmail, when(effectiveAt));
    await this.notify(oldEmail, message, change.id);
    await this.notify(newEmail, message, change.id);
    return { effectiveAt: effectiveAt.toISOString() };
  }

  async current(userId: string): Promise<EmailChangeView | null> {
    await this.applyDue({ userId });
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
    await this.applyDue({ userId });
    const open = await this.prisma.emailChange.findMany({
      where: { userId, cancelledAt: null, completedAt: null, failedReason: null },
    });
    if (open.length === 0) throw AuthErrors.emailChangeNotFound();
    await this.prisma.$transaction(async (tx) => {
      await tx.emailChange.updateMany({
        where: { id: { in: open.map((c) => c.id) }, cancelledAt: null, completedAt: null },
        data: { cancelledAt: new Date() },
      });
      await this.audit.record(
        {
          kind: "contact_change_cancelled",
          userId,
          details: { contact: "email", changeIds: open.map((c) => c.id) },
        },
        tx,
      );
    });
    const scheduled = open.find((c) => c.confirmedAt);
    if (scheduled) {
      const { oldEmail, newEmail } = await this.emails(userId, scheduled.newEmailCiphertext);
      await this.notify(oldEmail, T.noticeEmailChangeCancelled, scheduled.id);
      await this.notify(newEmail, T.noticeEmailChangeCancelled, scheduled.id);
    }
  }

  /**
   * Aplica as trocas vencidas (24 h) de uma conta só: a da pessoa que está usando a API.
   * Sem agendador ainda (o Inngest, da issue #5), elas são aplicadas quando a pessoa entra ou abre a conta.
   * Uma troca com problema fica no log e nunca derruba a requisição.
   */
  async applyDue(scope: ApplyScope): Promise<void> {
    const owner: Prisma.EmailChangeWhereInput =
      "userId" in scope
        ? { userId: scope.userId }
        : { OR: [{ newEmailHash: scope.emailHash }, { user: { emailHash: scope.emailHash } }] };
    let due;
    try {
      due = await this.prisma.emailChange.findMany({
        where: {
          ...owner,
          effectiveAt: { lte: new Date() },
          completedAt: null,
          cancelledAt: null,
          failedReason: null,
        },
        take: APPLY_BATCH,
        orderBy: { effectiveAt: "asc" },
      });
    } catch (error) {
      this.logger.error({ err: error }, "Não deu para buscar as trocas de e-mail vencidas.");
      return;
    }
    for (const change of due) {
      try {
        await this.applyOne(change);
      } catch (error) {
        this.logger.error({ err: error, changeId: change.id }, "Troca de e-mail não aplicada.");
      }
    }
  }

  private async applyOne(change: EmailChange): Promise<void> {
    const { oldEmail, newEmail } = await this.emails(change.userId, change.newEmailCiphertext);
    try {
      const applied = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.emailChange.updateMany({
          where: { id: change.id, completedAt: null, cancelledAt: null, failedReason: null },
          data: { completedAt: new Date() },
        });
        if (claimed.count === 0) return false;
        await tx.user.update({
          where: { id: change.userId },
          data: {
            emailCiphertext: change.newEmailCiphertext,
            emailHash: change.newEmailHash,
            version: { increment: 1 },
          },
        });
        // Os outros aparelhos saem: quem pegou a conta por um deles perde o acesso.
        await tx.session.updateMany({
          where: {
            userId: change.userId,
            revokedAt: null,
            ...(change.confirmedSessionId ? { id: { not: change.confirmedSessionId } } : {}),
          },
          data: { revokedAt: new Date(), revokedReason: "email_changed" },
        });
        await this.audit.record(
          {
            kind: "contact_change_completed",
            userId: change.userId,
            details: { contact: "email", changeId: change.id },
          },
          tx,
        );
        return true;
      });
      if (!applied) return;
    } catch (error) {
      // O e-mail novo virou conta de outra pessoa durante a espera: não troca e avisa.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        await this.prisma.emailChange.update({
          where: { id: change.id },
          data: { failedReason: "email_in_use" },
        });
        await this.notify(oldEmail, T.noticeEmailChangeFailed, change.id);
        return;
      }
      throw error;
    }
    await this.notify(oldEmail, T.noticeEmailChangeCompleted(newEmail), change.id);
    await this.notify(newEmail, T.noticeEmailChangeCompleted(newEmail), change.id);
  }

  /** Aviso é melhor esforço: se o e-mail falhar, fica no log e a troca segue. */
  private async notify(to: string, message: string, changeId: string): Promise<void> {
    try {
      await this.mailer.sendAccountNotice(to, message);
    } catch (error) {
      this.logger.error({ err: error, changeId }, "Aviso da troca de e-mail não foi enviado.");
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
