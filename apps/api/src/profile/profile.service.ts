import { Injectable } from "@nestjs/common";
import { maskCpf } from "@rumo/tipos";

import { CPF_CONTEXT } from "../auth/auth.constants";
import { AuthErrors } from "../auth/auth.errors";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { ProfileErrors } from "./profile.errors";
import type { ProfileView, UpdateProfileDto } from "./profile.schemas";

const select = { name: true, city: true, cpfCiphertext: true, version: true } as const;

/** Nome, cidade e CPF mascarado da própria pessoa (RF-CON-09). O id vem sempre da sessão, nunca do pedido. */
@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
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
}
