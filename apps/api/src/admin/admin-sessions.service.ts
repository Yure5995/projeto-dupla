import { randomBytes } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { AuthErrors } from "../auth/auth.errors";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import type { Prisma } from "../generated/prisma/client";
import type { AdminContext } from "./admin-route";

const MINUTE_MS = 60_000;
/** Tempo para completar o segundo fator depois do código do e-mail. */
export const ADMIN_PENDING_MS = 10 * MINUTE_MS;
/** Sessão curta (RNF-SEG-40): cai com 15 minutos sem uso e, mesmo em uso, 4 horas depois de entrar. */
export const ADMIN_IDLE_MS = 15 * MINUTE_MS;
export const ADMIN_MAX_MS = 4 * 60 * MINUTE_MS;
/** O uso é gravado no máximo uma vez por minuto, para não escrever no banco a cada chamada. */
const TOUCH_EVERY_MS = MINUTE_MS;

const TOKEN_CONTEXT = "admin_sessions.token";

/** Sessões do painel. O token é aleatório e só diz qual é a sessão: papel e segundo fator vêm do banco. */
@Injectable()
export class AdminSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
  ) {}

  /** Sessão à espera do segundo fator. */
  async open(adminId: string): Promise<string> {
    const { token, tokenHash } = this.newToken();
    await this.prisma.adminSession.create({
      data: { adminId, tokenHash, expiresAt: new Date(Date.now() + ADMIN_PENDING_MS) },
    });
    return token;
  }

  /** Segundo fator conferido: a sessão passa a valer, com um token novo. */
  async complete(tx: Prisma.TransactionClient, sessionId: string, now: Date): Promise<string> {
    const { token, tokenHash } = this.newToken();
    const updated = await tx.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: {
        tokenHash,
        secondFactorAt: now,
        lastUsedAt: now,
        expiresAt: new Date(now.getTime() + ADMIN_IDLE_MS),
      },
    });
    if (updated.count === 0) throw AuthErrors.sessionRevoked();
    return token;
  }

  /** Confere no banco, a cada chamada, a sessão e o papel: retirar o papel vale na hora. */
  async authenticate(token: string | undefined): Promise<AdminContext> {
    if (!token) throw AuthErrors.unauthenticated();
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: this.hash(token) },
      include: { admin: { include: { user: { select: { deletedAt: true } } } } },
    });
    if (!session) throw AuthErrors.unauthenticated();
    const { admin } = session;
    const secondFactor = session.secondFactorAt !== null;
    if (
      session.revokedAt ||
      admin.revokedAt ||
      admin.user.deletedAt ||
      (secondFactor && !admin.totpConfirmedAt)
    ) {
      throw AuthErrors.sessionRevoked();
    }
    const now = Date.now();
    if (session.expiresAt.getTime() <= now) throw AuthErrors.sessionExpired();

    let { expiresAt } = session;
    if (session.secondFactorAt && now - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
      const limit = session.secondFactorAt.getTime() + ADMIN_MAX_MS;
      expiresAt = new Date(Math.min(now + ADMIN_IDLE_MS, limit));
      await this.prisma.adminSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { lastUsedAt: new Date(now), expiresAt },
      });
    }
    return {
      adminId: admin.id,
      userId: admin.userId,
      sessionId: session.id,
      secondFactor,
      expiresAt,
    };
  }

  /** Sair nunca falha, mesmo sem sessão. */
  async close(token: string | undefined): Promise<void> {
    if (!token) return;
    await this.prisma.adminSession.updateMany({
      where: { tokenHash: this.hash(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private newToken() {
    const token = randomBytes(32).toString("base64url");
    return { token, tokenHash: this.hash(token) };
  }

  private hash(token: string) {
    return this.cipher.blindIndex(token, TOKEN_CONTEXT);
  }
}
