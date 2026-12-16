import { Injectable } from "@nestjs/common";

import { DEFAULT_CATEGORY_NAMES } from "../categories/categories.texts";
import { DEFAULT_CATEGORIES } from "../categories/default-categories";
import { PrismaService } from "../database/prisma.service";

type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];

/**
 * Espaço da pessoa (M2-01): onde ficam os dados do controle. Hoje cada pessoa tem um só, criado na primeira
 * vez que ela usa o controle, já com as categorias padrão (RF-CAT-01, RF-CAT-03).
 */
@Injectable()
export class SpacesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Id do espaço da pessoa. Cria na primeira vez; duas chamadas ao mesmo tempo não criam dois. */
  async personalSpaceId(userId: string): Promise<string> {
    const existing = await this.findOwned(this.prisma, userId);
    if (existing) return existing;

    return this.prisma.$transaction(async (tx) => {
      // Trava a linha da pessoa: a segunda chamada espera aqui e depois acha o espaço que a primeira criou.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      const created = await this.findOwned(tx, userId);
      if (created) return created;

      const space = await tx.space.create({
        data: { members: { create: { userId, role: "owner" } } },
      });
      await this.seedDefaultCategories(tx, space.id);
      return space.id;
    });
  }

  private async findOwned(db: Tx | PrismaService, userId: string): Promise<string | null> {
    const member = await db.spaceMember.findFirst({
      where: { userId, role: "owner", space: { deletedAt: null } },
      orderBy: { createdAt: "asc" },
      select: { spaceId: true },
    });
    return member?.spaceId ?? null;
  }

  private async seedDefaultCategories(tx: Tx, spaceId: string): Promise<void> {
    for (const [index, category] of DEFAULT_CATEGORIES.entries()) {
      await tx.category.create({
        data: {
          spaceId,
          kind: category.kind,
          name: DEFAULT_CATEGORY_NAMES[category.key],
          systemKey: category.key,
          icon: category.icon,
          sortOrder: index,
          children: {
            create: category.children.map((key, childIndex) => ({
              spaceId,
              kind: category.kind,
              name: DEFAULT_CATEGORY_NAMES[key],
              systemKey: key,
              sortOrder: childIndex,
            })),
          },
        },
      });
    }
  }
}
