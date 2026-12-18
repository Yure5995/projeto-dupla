import { randomInt, timingSafeEqual } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";

import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import type { User } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { AUTH_LIMITS, type AuthLimits } from "./auth-limits";
import { EMAIL_CONTEXT, MAX_ATTEMPTS } from "./auth.constants";
import { AuthErrors } from "./auth.errors";
import type { UserView, VerifyCodeDto } from "./auth.schemas";
import { EmailChangeService } from "./email-change.service";

export const CODE_TTL_SECONDS = 600;
export const RESEND_SECONDS = 60;
const DAY_MS = 86_400_000;

const IP_CONTEXT = "login_codes.ip";
const CODE_CONTEXT = "login_codes.code";

/** Cadastro e entrada por código de uso único (RF-CON-01, RNF-SEG-16, RNF-SEG-17). */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    @Inject(AUTH_LIMITS) private readonly limits: AuthLimits,
    private readonly emailChanges: EmailChangeService,
  ) {}

  /** Manda um código. A resposta é a mesma exista a conta ou não: a conta nem é consultada aqui. */
  async requestCode(
    email: string,
    ip: string,
  ): Promise<{
    expiresInSeconds: number;
    resendInSeconds: number;
    delivery: Mailer["loginDelivery"];
  }> {
    const now = new Date();
    const since = new Date(now.getTime() - DAY_MS);
    const emailHash = this.cipher.blindIndex(email, EMAIL_CONTEXT);
    const ipHash = this.cipher.blindIndex(ip, IP_CONTEXT);

    const last = await this.prisma.loginCode.findFirst({
      where: { emailHash },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (last) {
      const wait = RESEND_SECONDS - (now.getTime() - last.createdAt.getTime()) / 1000;
      if (wait > 0) throw AuthErrors.tooManyRequests(Math.ceil(wait));
    }

    const [perEmail, perIp, total] = await Promise.all([
      this.prisma.loginCode.count({ where: { emailHash, createdAt: { gte: since } } }),
      this.prisma.loginCode.count({ where: { ipHash, createdAt: { gte: since } } }),
      this.prisma.loginCode.count({ where: { createdAt: { gte: since } } }),
    ]);
    if (total >= this.limits.perDayTotal) {
      this.logger.warn("Teto diário de envio de códigos atingido.");
      throw AuthErrors.tooManyRequests(3600);
    }
    if (perEmail >= this.limits.perEmailPerDay || perIp >= this.limits.perIpPerDay) {
      throw AuthErrors.tooManyRequests(3600);
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this.prisma.loginCode.create({
      data: {
        emailHash,
        ipHash,
        codeHash: this.hashCode(email, code),
        expiresAt: new Date(now.getTime() + CODE_TTL_SECONDS * 1000),
      },
    });
    await this.mailer.sendLoginCode(email, code);
    return {
      expiresInSeconds: CODE_TTL_SECONDS,
      resendInSeconds: RESEND_SECONDS,
      delivery: this.mailer.loginDelivery,
    };
  }

  /** Confere o código. Conta nova sem aceite: `consent_required`, e o código não é gasto. */
  async verifyCode(body: VerifyCodeDto): Promise<{ user: UserView; isNewUser: boolean }> {
    const { email, code, consent } = body;
    const now = new Date();
    const emailHash = this.cipher.blindIndex(email, EMAIL_CONTEXT);
    // Uma troca de e-mail deste endereço que venceu as 24 h vale antes de procurar a conta.
    await this.emailChanges.applyDue({ emailHash });

    // Vale só o código mais novo deste e-mail.
    const latest = await this.prisma.loginCode.findFirst({
      where: { emailHash },
      orderBy: { createdAt: "desc" },
    });
    if (!latest || latest.consumedAt) throw AuthErrors.invalidCode();
    if (latest.attempts >= MAX_ATTEMPTS) throw AuthErrors.tooManyAttempts();
    if (latest.expiresAt <= now) throw AuthErrors.codeExpired();

    if (!timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(this.hashCode(email, code)))) {
      const updated = await this.prisma.loginCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      throw updated.attempts >= MAX_ATTEMPTS
        ? AuthErrors.tooManyAttempts()
        : AuthErrors.invalidCode();
    }

    const existing = await this.prisma.user.findUnique({ where: { emailHash } });
    if (!existing && !consent) {
      throw AuthErrors.consentRequired();
    }

    return this.prisma.$transaction(async (tx) => {
      // Gasta o código uma vez só, mesmo com dois cliques ao mesmo tempo.
      const consumed = await tx.loginCode.updateMany({
        where: { id: latest.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count === 0) throw AuthErrors.invalidCode();

      if (existing) return { user: this.toView(existing), isNewUser: false };

      const created = await tx.user.create({
        data: {
          emailCiphertext: this.cipher.encrypt(email, EMAIL_CONTEXT),
          emailHash,
          consents: {
            create: [
              { kind: "terms", documentVersion: consent!.termsVersion },
              { kind: "privacy", documentVersion: consent!.privacyVersion },
              { kind: "adult_declaration", documentVersion: consent!.termsVersion },
            ],
          },
        },
      });
      return { user: this.toView(created), isNewUser: true };
    });
  }

  /** Dados da conta para a tela. Conta apagada não aparece. */
  async findUser(id: string): Promise<UserView | null> {
    await this.emailChanges.applyDue({ userId: id });
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null } });
    return user ? this.toView(user) : null;
  }

  private hashCode(email: string, code: string) {
    return this.cipher.blindIndex(`${email}:${code}`, CODE_CONTEXT);
  }

  private toView(user: User): UserView {
    return {
      id: user.id,
      email: this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT),
      createdAt: user.createdAt.toISOString(),
    };
  }
}
