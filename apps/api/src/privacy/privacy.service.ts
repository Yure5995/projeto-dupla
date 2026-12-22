import { randomInt, timingSafeEqual } from "node:crypto";

import { Injectable, Logger } from "@nestjs/common";

import { EMAIL_CONTEXT, MAX_ATTEMPTS } from "../auth/auth.constants";
import { AuthErrors } from "../auth/auth.errors";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import type { IdentityConfirmation, IdentityPurpose } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { AccountExporter, exportCsv, exportJson } from "./account-export";
import { PrivacyErrors } from "./privacy.errors";
import { PRIVACY_TEXTS as T } from "./privacy.texts";

export const IDENTITY_CODE_TTL_SECONDS = 600;
/** A exclusão espera 24 h depois de confirmada, com aviso e opção de cancelar (RNF-SEG-19). */
export const DELETION_WAIT_MS = 24 * 3_600_000;
const RESEND_MS = 60_000;
const MAX_REQUESTS_PER_DAY = 10;
const DAY_MS = 86_400_000;
const CODE_CONTEXT = "identity_confirmations.code";

export interface DeletionView {
  status: "none" | "scheduled";
  effectiveAt: string | null;
}

/**
 * Direitos do titular na API (M7-11, RNF-SEG-36): confirmar a identidade de novo, por código no
 * e-mail da conta, antes de exportar os dados ou de marcar a exclusão da conta.
 */
@Injectable()
export class PrivacyService {
  private readonly logger = new Logger(PrivacyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly exporter: AccountExporter,
    private readonly audit: SecurityAuditService,
  ) {}

  /** Manda o código. Um pedido novo aposenta o código anterior do mesmo tipo. */
  async requestCode(
    userId: string,
    purpose: IdentityPurpose,
  ): Promise<{ expiresInSeconds: number }> {
    const now = new Date();
    if (purpose === "account_deletion" && (await this.scheduledDeletion(userId))) {
      throw PrivacyErrors.deletionAlreadyScheduled();
    }
    const recent = await this.prisma.identityConfirmation.findMany({
      where: { userId, purpose, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
      orderBy: { createdAt: "desc" },
    });
    // Cancelado sem ter sido confirmado e sem outro depois: o e-mail não saiu. Conta no limite do dia,
    // mas não na espera (mesma regra da #367).
    const last = recent[0];
    if (last && (last.confirmedAt || !last.cancelledAt)) {
      const wait = RESEND_MS - (now.getTime() - last.createdAt.getTime());
      if (wait > 0) throw AuthErrors.tooManyRequests(Math.ceil(wait / 1000));
    }
    if (recent.length >= MAX_REQUESTS_PER_DAY) throw AuthErrors.tooManyRequests(3600);

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.identityConfirmation.updateMany({
        where: { userId, purpose, confirmedAt: null, cancelledAt: null },
        data: { cancelledAt: now },
      });
      return tx.identityConfirmation.create({
        data: {
          userId,
          purpose,
          codeHash: this.hashCode(userId, purpose, code),
          codeExpiresAt: new Date(now.getTime() + IDENTITY_CODE_TTL_SECONDS * 1000),
        },
        select: { id: true },
      });
    });
    const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
    try {
      await this.mailer.sendIdentityCode(email, code, purpose);
    } catch (error) {
      // No log, só o tipo do erro: nada da pessoa (RNF-SEG-39). O código que não saiu deixa de valer.
      this.logger.error(
        `Código de confirmação não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
      );
      await this.prisma.identityConfirmation.updateMany({
        where: { id: created.id, confirmedAt: null, cancelledAt: null },
        data: { cancelledAt: new Date() },
      });
      throw PrivacyErrors.codeNotSent();
    }
    return { expiresInSeconds: IDENTITY_CODE_TTL_SECONDS };
  }

  /** Confere o código e devolve o arquivo. O código vale para um arquivo só. */
  async exportData(
    userId: string,
    code: string,
    format: "json" | "csv",
  ): Promise<{ content: string; fileName: string }> {
    const confirmation = await this.checkCode(userId, "data_export", code);
    const now = new Date();
    const used = await this.prisma.identityConfirmation.updateMany({
      where: { id: confirmation.id, confirmedAt: null, cancelledAt: null },
      data: { confirmedAt: now, completedAt: now },
    });
    if (used.count === 0) throw AuthErrors.invalidCode();

    const data = await this.exporter.build(userId, now);
    await this.audit.record({
      kind: "data_exported",
      userId,
      details: { scope: "account", format },
    });
    const day = now.toISOString().slice(0, 10);
    return format === "csv"
      ? { content: exportCsv(data), fileName: `${T.exportFileName}-${day}.csv` }
      : { content: exportJson(data), fileName: `${T.exportFileName}-${day}.json` };
  }

  /** Confere o código e marca a exclusão para 24 h depois, com aviso no e-mail da conta. */
  async confirmDeletion(userId: string, code: string): Promise<{ effectiveAt: string }> {
    const confirmation = await this.checkCode(userId, "account_deletion", code);
    const now = new Date();
    const effectiveAt = new Date(now.getTime() + DELETION_WAIT_MS);
    const marked = await this.prisma.identityConfirmation.updateMany({
      where: { id: confirmation.id, confirmedAt: null, cancelledAt: null },
      data: { confirmedAt: now, effectiveAt },
    });
    if (marked.count === 0) throw AuthErrors.invalidCode();
    await this.notify(userId, T.noticeDeletionScheduled(effectiveAt));
    return { effectiveAt: effectiveAt.toISOString() };
  }

  async deletion(userId: string): Promise<DeletionView> {
    const scheduled = await this.scheduledDeletion(userId);
    return scheduled
      ? { status: "scheduled", effectiveAt: scheduled.effectiveAt!.toISOString() }
      : { status: "none", effectiveAt: null };
  }

  async cancelDeletion(userId: string): Promise<void> {
    const cancelled = await this.prisma.identityConfirmation.updateMany({
      where: {
        userId,
        purpose: "account_deletion",
        confirmedAt: { not: null },
        completedAt: null,
        cancelledAt: null,
      },
      data: { cancelledAt: new Date() },
    });
    if (cancelled.count === 0) throw PrivacyErrors.deletionNotFound();
    await this.notify(userId, T.noticeDeletionCancelled);
  }

  private scheduledDeletion(userId: string) {
    return this.prisma.identityConfirmation.findFirst({
      where: {
        userId,
        purpose: "account_deletion",
        confirmedAt: { not: null },
        completedAt: null,
        cancelledAt: null,
      },
    });
  }

  private async checkCode(
    userId: string,
    purpose: IdentityPurpose,
    code: string,
  ): Promise<IdentityConfirmation> {
    const latest = await this.prisma.identityConfirmation.findFirst({
      where: { userId, purpose },
      orderBy: { createdAt: "desc" },
    });
    if (!latest || latest.confirmedAt || latest.cancelledAt) throw PrivacyErrors.noCodeRequested();
    if (latest.attempts >= MAX_ATTEMPTS) throw AuthErrors.tooManyAttempts();
    if (latest.codeExpiresAt <= new Date()) throw AuthErrors.codeExpired();
    const expected = Buffer.from(this.hashCode(userId, purpose, code));
    if (!timingSafeEqual(Buffer.from(latest.codeHash), expected)) {
      const updated = await this.prisma.identityConfirmation.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      throw updated.attempts >= MAX_ATTEMPTS
        ? AuthErrors.tooManyAttempts()
        : AuthErrors.invalidCode();
    }
    return latest;
  }

  private hashCode(userId: string, purpose: IdentityPurpose, code: string) {
    return this.cipher.blindIndex(`${userId}:${purpose}:${code}`, CODE_CONTEXT);
  }

  /** Aviso é melhor esforço: se o e-mail falhar, fica no log e o pedido segue. */
  private async notify(userId: string, message: string): Promise<void> {
    try {
      const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
      await this.mailer.sendAccountNotice(
        this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT),
        message,
      );
    } catch (error) {
      this.logger.error({ err: error }, "Aviso de exclusão de conta não enviado.");
    }
  }
}
