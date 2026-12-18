import { Injectable } from "@nestjs/common";

import { AuthErrors } from "../auth/auth.errors";
import { PrismaService } from "../database/prisma.service";
import { ProfileErrors } from "./profile.errors";
import type { ProfileView, UpdateProfileDto } from "./profile.schemas";

const select = { name: true, city: true, version: true } as const;

/** Nome e cidade da própria pessoa (RF-CON-09). O id vem sempre da sessão, nunca do pedido. */
@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<ProfileView> {
    const row = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      select,
    });
    if (!row) throw AuthErrors.unauthenticated();
    return row;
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
