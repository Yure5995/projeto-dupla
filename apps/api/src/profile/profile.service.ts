import { Injectable } from "@nestjs/common";
import { maskCpf } from "@rumo/tipos";

import { CPF_CONTEXT, MAX_ATTEMPTS } from "../auth/auth.constants";
import { AuthErrors } from "../auth/auth.errors";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { SecurityAuditService } from "../security-audit/security-audit.service";
import { ProfileErrors } from "./profile.errors";
import type { ProfileView, UpdateProfileDto } from "./profile.schemas";

const select = { name: true, city: true, cpfCiphertext: true, version: true } as const;

const DAY_MS = 86_400_000;
const CPF_REFUSED = "cpf_refused";

/** Nome, cidade e CPF mascarado da própria pessoa (RF-CON-09). O id vem sempre da sessão, nunca do pedido. */
@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly audit: SecurityAuditService,
  ) {}

  async get(userId: string): Promise<ProfileView> {
    const row = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select,
    });
    if (!row) throw AuthErrors.unauthenticated();
    const { cpfCiphertext, ...profile } = row;
    return {
      ...profile,
      maskedCpf: cpfCiphertext ? maskCpf(this.cipher.decrypt(cpfCiphertext, CPF_CONTEXT)) : null,
    };
  }

  async update(userId: string, input: UpdateProfileDto): Promise<ProfileView> {
    const { version, name, city } = input;
    // Só grava se ninguém mudou a conta desde que a pessoa abriu a tela (RNF-DAD-09).
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, version, deletedAt: null },
      data: {
        ...(name === undefined ? {} : { name }),
        ...(city === undefined ? {} : { city }),
        version: { increment: 1 },
      },
    });
    if (count === 0) throw ProfileErrors.versionConflict();
    return this.get(userId);
  }

  /**
   * CPF de conta antiga (M2-24), com as regras do cadastro: uma conta por CPF, erro que não diz o
   * motivo e 5 recusas no máximo, aqui por pessoa em 24 h.
   */
  async setCpf(userId: string, cpf: string): Promise<ProfileView> {
    const cpfHash = this.cipher.blindIndex(cpf, CPF_CONTEXT);
    const save = this.prisma.$transaction(async (tx) => {
      // Trava a conta: pedidos juntos da mesma pessoa não passam do limite.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const user = await tx.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { cpfHash: true },
      });
      if (!user) throw AuthErrors.unauthenticated();
      if (user.cpfHash) throw ProfileErrors.cpfAlreadySet();

      const refusals = await tx.securityEvent.findMany({
        where: {
          userId,
          kind: "login_failed",
          occurredAt: { gte: new Date(Date.now() - DAY_MS) },
          details: { path: ["reason"], equals: CPF_REFUSED },
        },
        orderBy: { occurredAt: "desc" },
        take: MAX_ATTEMPTS,
        select: { occurredAt: true },
      });
      if (refusals.length >= MAX_ATTEMPTS) {
        const freeAt = refusals[MAX_ATTEMPTS - 1]!.occurredAt.getTime() + DAY_MS;
        throw ProfileErrors.tooManyCpfAttempts(
          Math.max(1, Math.ceil((freeAt - Date.now()) / 1000)),
        );
      }

      if (await tx.user.findUnique({ where: { cpfHash }, select: { id: true } })) {
        await this.recordCpfRefusal(userId, tx);
        return false;
      }
      // Não mexe na `version`: o CPF não faz parte do formulário de nome e cidade.
      await tx.user.update({
        where: { id: userId },
        data: { cpfCiphertext: this.cipher.encrypt(cpf, CPF_CONTEXT), cpfHash },
      });
      return true;
    });

    let saved: boolean;
    try {
      saved = await save;
    } catch (error) {
      // Duas contas com o mesmo CPF ao mesmo tempo: o índice único do banco deixa passar só uma.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        throw error;
      }
      await this.recordCpfRefusal(userId);
      saved = false;
    }
    if (!saved) throw ProfileErrors.cpfRefused();
    return this.get(userId);
  }

  /** A recusa fica na auditoria, sem o número, e é dela que sai a conta das tentativas. */
  private recordCpfRefusal(userId: string, tx?: Prisma.TransactionClient): Promise<void> {
    return this.audit.record(
      { kind: "login_failed", userId, details: { reason: CPF_REFUSED } },
      tx,
    );
  }
}
