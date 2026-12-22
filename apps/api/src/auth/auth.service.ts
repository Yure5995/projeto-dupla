import { randomInt, timingSafeEqual } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";

import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import type { User } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { AUTH_LIMITS, type AuthLimits } from "./auth-limits";
import { CPF_CONTEXT, EMAIL_CONTEXT, MAX_ATTEMPTS } from "./auth.constants";
import { AuthErrors } from "./auth.errors";
import type { UserView, VerifyCodeDto } from "./auth.schemas";
import { EmailChangeService } from "./email-change.service";

export const CODE_TTL_SECONDS = 600;
export const RESEND_SECONDS = 60;
const DAY_MS = 86_400_000;

const IP_CONTEXT = "login_codes.ip";
const CPF_UNIQUE_INDEX = "users_cpf_hash_key";

/**
 * O `P2002` veio do índice único do CPF? Com o adaptador do Postgres o Prisma diz o índice em
 * `meta.driverAdapterError.cause.constraint`; o `meta.target` fica para o motor sem adaptador.
 */
export function isCpfTaken(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }
  const meta = error.meta as
    | {
        target?: unknown;
        driverAdapterError?: { cause?: { constraint?: { index?: unknown; fields?: unknown } } };
      }
    | undefined;
  const constraint = meta?.driverAdapterError?.cause?.constraint;
  if (constraint?.index === CPF_UNIQUE_INDEX) return true;
  const columns = [constraint?.fields, meta?.target].flatMap((v) =>
    Array.isArray(v) ? v : typeof v === "string" ? [v] : [],
  );
  return columns.some((c) => c === "cpf_hash" || c === "cpfHash" || c === CPF_UNIQUE_INDEX);
}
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
    private readonly audit: SecurityAuditService,
  ) {}

  /**
   * Código que chegou a sair. O que falhou no envio fica com `expiresAt` igual a `createdAt`: não vale
   * para entrar nem conta na espera de 60 s, mas continua nos limites por e-mail, por IP e por dia.
   */
  private sentCodes(emailHash: ReturnType<FieldCipher["blindIndex"]>): Prisma.LoginCodeWhereInput {
    return { emailHash, NOT: { expiresAt: { equals: this.prisma.loginCode.fields.createdAt } } };
  }

  /** Manda um código. A resposta é a mesma exista a conta ou não: a conta nem é consultada aqui. */
  async requestCode(
    email: string,
    ip: string,
  ): Promise<{ expiresInSeconds: number; resendInSeconds: number }> {
    const now = new Date();
    const since = new Date(now.getTime() - DAY_MS);
    const emailHash = this.cipher.blindIndex(email, EMAIL_CONTEXT);
    const ipHash = this.cipher.blindIndex(ip, IP_CONTEXT);

    const last = await this.prisma.loginCode.findFirst({
      where: this.sentCodes(emailHash),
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
    const created = await this.prisma.loginCode.create({
      data: {
        emailHash,
        ipHash,
        codeHash: this.hashCode(email, code),
        expiresAt: new Date(now.getTime() + CODE_TTL_SECONDS * 1000),
      },
      select: { id: true, createdAt: true },
    });
    try {
      await this.mailer.sendLoginCode(email, code);
    } catch (error) {
      // No log, só o tipo do erro: nada da pessoa (RNF-SEG-39).
      this.logger.error(
        `Código de entrada não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
      );
      await this.prisma.loginCode.update({
        where: { id: created.id },
        data: { expiresAt: created.createdAt },
      });
      throw AuthErrors.codeNotSent();
    }
    return { expiresInSeconds: CODE_TTL_SECONDS, resendInSeconds: RESEND_SECONDS };
  }

  /**
   * Confere o código. Conta nova sem aceite (`consent_required`) ou sem CPF (`cpf_required`): o código
   * não é gasto.
   */
  async verifyCode(body: VerifyCodeDto): Promise<{ user: UserView; isNewUser: boolean }> {
    const { email, code, consent, cpf } = body;
    const now = new Date();
    const emailHash = this.cipher.blindIndex(email, EMAIL_CONTEXT);
    // Uma troca de e-mail deste endereço que venceu as 24 h vale antes de procurar a conta.
    await this.emailChanges.applyDue({ emailHash });

    // Vale só o código mais novo deste e-mail, entre os que chegaram a sair.
    const latest = await this.prisma.loginCode.findFirst({
      where: this.sentCodes(emailHash),
      orderBy: { createdAt: "desc" },
    });
    if (!latest || latest.consumedAt) {
      await this.recordFailure(emailHash, "invalid_code");
      throw AuthErrors.invalidCode();
    }
    if (latest.attempts >= MAX_ATTEMPTS) {
      await this.recordFailure(emailHash, "too_many_attempts");
      throw AuthErrors.tooManyAttempts();
    }
    if (latest.expiresAt <= now) {
      await this.recordFailure(emailHash, "code_expired");
      throw AuthErrors.codeExpired();
    }

    if (!timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(this.hashCode(email, code)))) {
      const updated = await this.prisma.loginCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      const blocked = updated.attempts >= MAX_ATTEMPTS;
      await this.recordFailure(emailHash, blocked ? "too_many_attempts" : "wrong_code");
      throw blocked ? AuthErrors.tooManyAttempts() : AuthErrors.invalidCode();
    }

    const existing = await this.prisma.user.findUnique({ where: { emailHash } });
    if (!existing && !consent) {
      throw AuthErrors.consentRequired();
    }
    if (!existing && !cpf) throw AuthErrors.cpfRequired();

    const enter = this.prisma.$transaction(async (tx) => {
      // Gasta o código uma vez só, mesmo com dois cliques ao mesmo tempo.
      const consumed = await tx.loginCode.updateMany({
        where: { id: latest.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count === 0) throw AuthErrors.invalidCode();

      if (existing) {
        await this.audit.record(
          { kind: "login_succeeded", userId: existing.id, details: { newAccount: false } },
          tx,
        );
        return { user: this.toView(existing), isNewUser: false };
      }

      const created = await tx.user.create({
        data: {
          emailCiphertext: this.cipher.encrypt(email, EMAIL_CONTEXT),
          emailHash,
          cpfCiphertext: this.cipher.encrypt(cpf!, CPF_CONTEXT),
          cpfHash: this.cipher.blindIndex(cpf!, CPF_CONTEXT),
          consents: {
            create: [
              { kind: "terms", documentVersion: consent!.termsVersion },
              { kind: "privacy", documentVersion: consent!.privacyVersion },
              { kind: "adult_declaration", documentVersion: consent!.termsVersion },
            ],
          },
        },
      });
      await this.audit.record(
        {
          kind: "consent_given",
          userId: created.id,
          details: {
            kinds: ["terms", "privacy", "adult_declaration"],
            termsVersion: consent!.termsVersion,
            privacyVersion: consent!.privacyVersion,
          },
        },
        tx,
      );
      await this.audit.record(
        { kind: "login_succeeded", userId: created.id, details: { newAccount: true } },
        tx,
      );
      return { user: this.toView(created), isNewUser: true };
    });
    try {
      return await enter;
    } catch (error) {
      // Uma conta por CPF: quem garante é o índice único do banco, mesmo com dois cadastros juntos.
      // Só a colisão no índice do CPF vira recusa; outro índice repetido segue como erro.
      if (isCpfTaken(error)) return this.refuseSignup(latest.id, emailHash);
      throw error;
    }
  }

  /**
   * CPF que já tem conta. A transação desfez tudo, então o código continua valendo para corrigir um
   * número digitado errado, mas conta como tentativa: na 5ª ele queima, para ninguém testar uma lista
   * de CPFs com um código só.
   */
  private async refuseSignup(
    codeId: string,
    emailHash: ReturnType<FieldCipher["blindIndex"]>,
  ): Promise<never> {
    const { attempts } = await this.prisma.loginCode.update({
      where: { id: codeId },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });
    await this.recordFailure(emailHash, "signup_refused");
    throw attempts >= MAX_ATTEMPTS ? AuthErrors.tooManyAttempts() : AuthErrors.signupRefused();
  }

  /**
   * Falha de entrada vai para a auditoria com o motivo e, se houver conta com o e-mail, o id dela.
   * A busca roda nas duas situações e nada disso muda a resposta (RNF-SEG-17).
   */
  private async recordFailure(
    emailHash: ReturnType<FieldCipher["blindIndex"]>,
    reason: string,
  ): Promise<void> {
    const user = await this.prisma.user
      .findUnique({ where: { emailHash }, select: { id: true } })
      .catch(() => null);
    await this.audit.recordQuietly({
      kind: "login_failed",
      userId: user?.id ?? null,
      details: { reason },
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
