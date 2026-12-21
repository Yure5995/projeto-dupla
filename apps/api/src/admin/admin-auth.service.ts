import { timingSafeEqual } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { AuthErrors } from "../auth/auth.errors";
import { AuthService } from "../auth/auth.service";
import { ApiError } from "../common/api-error";
import { totpSecretContext } from "../common/crypto/encrypted-fields";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import type { Admin } from "../generated/prisma/client";
import type { AdminContext } from "./admin-route";
import { AdminSessionsService } from "./admin-sessions.service";
import { AdminErrors } from "./admin.errors";
import { ADMIN_TEXTS } from "./admin.texts";
import { maskEmail } from "./masking";
import { hashSetupCode } from "./setup-code";
import { matchTotp, newTotpSecret, otpauthUrl } from "./totp";

export const MAX_SECOND_FACTOR_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60_000;

export type NextStep = "second_factor_setup" | "second_factor";

/** Entrada no painel: código do e-mail e, sempre, app autenticador (RF-ADM-01, RNF-SEG-10, RNF-SEG-40). */
@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly auth: AuthService,
    private readonly sessions: AdminSessionsService,
  ) {}

  /** Primeiro passo. Só quem provou que é dono do e-mail fica sabendo se ele é de admin. */
  async login(email: string, code: string): Promise<{ token: string; nextStep: NextStep }> {
    const { user } = await this.auth
      .verifyCode({ email, code, rememberDevice: false })
      .catch((e) => {
        // Sem conta, o login do app pediria o aceite. Aqui ninguém cria conta.
        throw e instanceof ApiError && e.code === "consent_required" ? AdminErrors.adminOnly() : e;
      });
    const admin = await this.prisma.admin.findFirst({
      where: { userId: user.id, revokedAt: null, user: { deletedAt: null } },
    });
    if (!admin) throw AdminErrors.adminOnly();
    return {
      token: await this.sessions.open(admin.id),
      nextStep: admin.totpConfirmedAt ? "second_factor" : "second_factor_setup",
    };
  }

  /**
   * Gera o segredo e devolve uma vez só. Precisa do código de cadastro que o script mostrou: quem tomou o
   * e-mail não cadastra o próprio celular. Chamar de novo, antes de confirmar, troca o segredo.
   */
  async setup(context: AdminContext, setupCode: string) {
    const admin = await this.find(context);
    if (admin.totpConfirmedAt) throw AdminErrors.alreadySet();
    await this.reserveAttempt(admin.id);
    const valid =
      admin.setupCodeHash !== null &&
      this.setupOpen(admin) &&
      timingSafeEqual(admin.setupCodeHash, hashSetupCode(this.cipher, admin.userId, setupCode));
    if (!valid) throw AdminErrors.invalidSetupCode();

    const secret = newTotpSecret();
    const saved = await this.prisma.admin.updateMany({
      where: {
        id: admin.id,
        revokedAt: null,
        totpConfirmedAt: null,
        setupCodeHash: admin.setupCodeHash,
      },
      data: {
        totpSecretCiphertext: this.cipher.encrypt(secret, totpSecretContext(admin.userId)),
        totpLastStep: null,
        failedAttempts: 0,
        lockedUntil: null,
      },
    });
    if (saved.count === 0) throw AdminErrors.invalidSetupCode();
    const account = maskEmail(await this.emailOf(admin.userId));
    return { secret, otpauthUrl: otpauthUrl(secret, ADMIN_TEXTS.issuer, account) };
  }

  /** O segredo novo só passa a valer com um código certo do app. O código de cadastro morre junto. */
  async confirmSetup(context: AdminContext, code: string): Promise<string> {
    const admin = await this.find(context);
    if (admin.totpConfirmedAt) throw AdminErrors.alreadySet();
    if (!admin.totpSecretCiphertext) throw AdminErrors.setupMissing();
    if (!this.setupOpen(admin)) throw AdminErrors.invalidSetupCode();
    return this.useCode(context, admin, code);
  }

  async verify(context: AdminContext, code: string): Promise<string> {
    const admin = await this.find(context);
    if (!admin.totpConfirmedAt) throw AdminErrors.setupMissing();
    return this.useCode(context, admin, code);
  }

  /** E-mail da conta do admin. Sai mascarado, como todo dado pessoal no painel. */
  async emailOf(userId: string): Promise<string> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
  }

  private async find(context: AdminContext): Promise<Admin> {
    const admin = await this.prisma.admin.findFirst({
      where: { id: context.adminId, revokedAt: null },
    });
    if (!admin) throw AuthErrors.sessionRevoked();
    return admin;
  }

  private setupOpen(admin: Admin): boolean {
    return admin.setupExpiresAt !== null && admin.setupExpiresAt.getTime() > Date.now();
  }

  /** Confere o código, gasta ele e completa a sessão, tudo ou nada. */
  private async useCode(context: AdminContext, admin: Admin, code: string): Promise<string> {
    await this.reserveAttempt(admin.id);
    const ciphertext = admin.totpSecretCiphertext;
    if (!ciphertext) throw AdminErrors.setupMissing();
    const secret = this.cipher.decrypt(ciphertext, totpSecretContext(admin.userId));
    const step = matchTotp(secret, code, admin.totpLastStep);
    if (step === null) throw AdminErrors.invalidCode();

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      // O mesmo código em dois pedidos juntos: só um passa. E só vale para o segredo que foi conferido.
      const used = await tx.admin.updateMany({
        where: {
          id: admin.id,
          revokedAt: null,
          totpSecretCiphertext: ciphertext,
          totpConfirmedAt: admin.totpConfirmedAt,
          OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }],
        },
        data: {
          totpLastStep: step,
          totpConfirmedAt: admin.totpConfirmedAt ?? now,
          setupCodeHash: null,
          setupExpiresAt: null,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (used.count === 0) throw AdminErrors.invalidCode();
      return this.sessions.complete(tx, context.sessionId, now);
    });
  }

  /**
   * Conta a tentativa antes de conferir, num comando só: pedidos juntos não passam do limite. A 5ª já trava por
   * 15 minutos; se ela estiver certa, o acerto destrava.
   */
  private async reserveAttempt(adminId: string): Promise<void> {
    const now = new Date();
    const until = new Date(now.getTime() + LOCK_MS);
    const reserved = await this.prisma.$executeRaw`
      UPDATE admins SET
        failed_attempts = CASE WHEN locked_until IS NULL THEN failed_attempts + 1 ELSE 1 END,
        locked_until = CASE
          WHEN locked_until IS NULL AND failed_attempts + 1 >= ${MAX_SECOND_FACTOR_ATTEMPTS}::int
          THEN ${until}::timestamptz END
      WHERE id = ${adminId}::uuid AND (locked_until IS NULL OR locked_until <= ${now}::timestamptz)`;
    if (reserved > 0) return;
    const locked = await this.prisma.admin.findUnique({ where: { id: adminId } });
    const wait = (locked?.lockedUntil?.getTime() ?? until.getTime()) - now.getTime();
    throw AdminErrors.locked(Math.max(1, Math.ceil(wait / 1000)));
  }
}
