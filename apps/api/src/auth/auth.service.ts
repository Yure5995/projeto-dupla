import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";

import { Inject, Injectable, Logger } from "@nestjs/common";

import { ApiError } from "../common/api-error";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import type { User } from "../generated/prisma/client";
import { Mailer } from "../mail/mailer";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { AUTH_LIMITS, type AuthLimits } from "./auth-limits";
import { CPF_CONTEXT, EMAIL_CONTEXT, MAX_ATTEMPTS } from "./auth.constants";
import { AuthErrors } from "./auth.errors";
import type { SignupDto, UserView, VerifyCodeDto } from "./auth.schemas";
import { EmailChangeService } from "./email-change.service";

export const CODE_TTL_SECONDS = 600;
export const RESEND_SECONDS = 60;
const DAY_MS = 86_400_000;
/** Prazo para ler os termos e terminar o cadastro (M7-28, RNF-ACE-05). */
const SIGNUP_PASS_TTL_MS = DAY_MS;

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
const SIGNUP_PASS_CONTEXT = "signup_passes.pass";

type EmailHash = ReturnType<FieldCipher["blindIndex"]>;

/** Código certo de um e-mail sem conta: falta o aceite ou o CPF. Leva o passe para quem responde. */
export class SignupPendingError extends ApiError {
  constructor(
    private readonly reason: ApiError,
    readonly pass: string,
    readonly expiresAt: Date,
  ) {
    super(reason.getStatus(), reason.code, reason.userMessage);
  }

  /** O aplicativo não usa cookie: recebe o passe junto do erro (contrato, seção 5). */
  withPassInBody(): ApiError {
    const { reason } = this;
    return new ApiError(reason.getStatus(), reason.code, reason.userMessage, undefined, {
      signupPass: this.pass,
    });
  }
}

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
   * Confere o código. Conta nova sem aceite (`consent_required`) ou sem CPF (`cpf_required`): com
   * `issueSignupPass`, o código é gasto e o erro leva um passe para terminar o cadastro em até 24 horas
   * (M7-28). Sem ele, nada é gasto: é o caso do painel, onde ninguém cria conta.
   */
  async verifyCode(
    body: VerifyCodeDto,
    { issueSignupPass = false } = {},
  ): Promise<{ user: UserView; isNewUser: boolean }> {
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
    if (!existing && (!consent || !cpf)) {
      const missing = consent ? AuthErrors.cpfRequired() : AuthErrors.consentRequired();
      throw issueSignupPass ? await this.swapForPass(latest.id, emailHash, now, missing) : missing;
    }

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

      const created = await this.createAccount(tx, email, emailHash, consent!, cpf!);
      return { user: this.toView(created), isNewUser: true };
    });
    try {
      return await enter;
    } catch (error) {
      // Uma conta por CPF: quem garante é o índice único do banco, mesmo com dois cadastros juntos.
      // Só a colisão no índice do CPF vira recusa; outro índice repetido segue como erro.
      if (!isCpfTaken(error)) throw error;
      const { attempts } = await this.prisma.loginCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      return this.refuseSignup(attempts, emailHash);
    }
  }

  /**
   * Termina o cadastro com o passe que o `verify` deu no lugar do código. O passe só cria a conta do
   * e-mail que recebeu o código: vencido, já usado, de outro e-mail ou com conta já criada, não entra.
   */
  async finishSignup(body: SignupDto, pass: string | undefined): Promise<UserView> {
    const { email, consent, cpf } = body;
    const now = new Date();
    const emailHash = this.cipher.blindIndex(email, EMAIL_CONTEXT);
    await this.emailChanges.applyDue({ emailHash });

    const saved = pass
      ? await this.prisma.signupPass.findUnique({
          where: { emailHash, passHash: this.hashPass(pass) },
        })
      : null;
    const hasAccount = await this.prisma.user.count({ where: { emailHash } });
    if (!saved || saved.expiresAt <= now || hasAccount > 0) {
      await this.recordFailure(emailHash, "signup_expired");
      throw AuthErrors.signupExpired();
    }
    if (saved.attempts >= MAX_ATTEMPTS) {
      await this.recordFailure(emailHash, "too_many_attempts");
      throw AuthErrors.tooManyAttempts();
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Uso único, mesmo com dois cliques ao mesmo tempo: quem apaga a linha é quem cria a conta.
        const used = await tx.signupPass.deleteMany({ where: { id: saved.id } });
        if (used.count === 0) throw AuthErrors.signupExpired();
        return this.toView(await this.createAccount(tx, email, emailHash, consent, cpf));
      });
    } catch (error) {
      if (!isCpfTaken(error)) throw error;
      const [row] = await this.prisma.signupPass.updateManyAndReturn({
        where: { id: saved.id },
        data: { attempts: { increment: 1 } },
        select: { attempts: true },
      });
      return this.refuseSignup(row?.attempts ?? MAX_ATTEMPTS, emailHash);
    }
  }

  /** Gasta o código e cria o passe no lugar dele, tudo ou nada. Só o hash do passe fica no banco. */
  private async swapForPass(
    codeId: string,
    emailHash: EmailHash,
    now: Date,
    missing: ApiError,
  ): Promise<SignupPendingError> {
    const pass = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now.getTime() + SIGNUP_PASS_TTL_MS);
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.loginCode.updateMany({
        where: { id: codeId, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count === 0) throw AuthErrors.invalidCode();
      // O passe anterior deste e-mail deixa de valer, e os vencidos de qualquer e-mail saem do banco.
      await tx.signupPass.deleteMany({
        where: { OR: [{ emailHash }, { expiresAt: { lte: now } }] },
      });
      await tx.signupPass.create({
        data: { emailHash, passHash: this.hashPass(pass), expiresAt },
      });
    });
    return new SignupPendingError(missing, pass, expiresAt);
  }

  /** Cria a conta com o CPF e os aceites, e registra os dois na auditoria. */
  private async createAccount(
    tx: Prisma.TransactionClient,
    email: string,
    emailHash: EmailHash,
    consent: SignupDto["consent"],
    cpf: string,
  ): Promise<User> {
    const created = await tx.user.create({
      data: {
        emailCiphertext: this.cipher.encrypt(email, EMAIL_CONTEXT),
        emailHash,
        cpfCiphertext: this.cipher.encrypt(cpf, CPF_CONTEXT),
        cpfHash: this.cipher.blindIndex(cpf, CPF_CONTEXT),
        consents: {
          create: [
            { kind: "terms", documentVersion: consent.termsVersion },
            { kind: "privacy", documentVersion: consent.privacyVersion },
            { kind: "adult_declaration", documentVersion: consent.termsVersion },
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
          termsVersion: consent.termsVersion,
          privacyVersion: consent.privacyVersion,
        },
      },
      tx,
    );
    await this.audit.record(
      { kind: "login_succeeded", userId: created.id, details: { newAccount: true } },
      tx,
    );
    return created;
  }

  /**
   * CPF que já tem conta. A transação desfez tudo, então o código ou o passe continua valendo para
   * corrigir um número digitado errado, mas conta como tentativa: na 5ª ele queima, para ninguém testar
   * uma lista de CPFs com um código só.
   */
  private async refuseSignup(attempts: number, emailHash: EmailHash): Promise<never> {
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

  private hashPass(pass: string) {
    return this.cipher.blindIndex(pass, SIGNUP_PASS_CONTEXT);
  }

  private toView(user: User): UserView {
    return {
      id: user.id,
      email: this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT),
      createdAt: user.createdAt.toISOString(),
    };
  }
}
