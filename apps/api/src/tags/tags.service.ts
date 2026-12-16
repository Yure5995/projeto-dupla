import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { SpacesService } from "../spaces/spaces.service";
import { TagErrors } from "./tags.errors";
import { tagKey } from "./tags.schemas";
import type { TagView } from "./tags.schemas";

type Db = Pick<PrismaService, "tag">;

/** Limite por espaço: as tags são livres, mas uma lista sem fim não ajuda ninguém a filtrar. */
export const MAX_TAGS_PER_SPACE = 500;

const select = {
  id: true,
  name: true,
  version: true,
  _count: { select: { entries: { where: { entry: { deletedAt: null } } } } },
} as const;

type TagRow = { id: string; name: string; version: number; _count: { entries: number } };

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/**
 * Tags livres do espaço da pessoa (RF-LAN-09), além da categoria. Apagar uma tag tira ela dos
 * lançamentos; os lançamentos ficam. Toda busca filtra pelo espaço da pessoa (RNF-SEG-13).
 */
@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  /** Em ordem alfabética, com quantos lançamentos cada uma tem. */
  async list(userId: string): Promise<TagView[]> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const rows = await this.prisma.tag.findMany({
      where: { spaceId },
      orderBy: [{ nameKey: "asc" }, { id: "asc" }],
      select,
    });
    return rows.map(toView);
  }

  async create(userId: string, input: { name: string }): Promise<TagView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const count = await this.prisma.tag.count({ where: { spaceId } });
    if (count >= MAX_TAGS_PER_SPACE) throw TagErrors.tooMany();
    try {
      const row = await this.prisma.tag.create({
        data: { spaceId, name: input.name, nameKey: tagKey(input.name) },
        select,
      });
      return toView(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw TagErrors.nameTaken();
      throw error;
    }
  }

  async rename(
    userId: string,
    id: string,
    input: { version: number; name: string },
  ): Promise<TagView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const current = await this.prisma.tag.findFirst({
      where: { id, spaceId },
      select: { id: true },
    });
    if (!current) throw TagErrors.notFound();
    try {
      // Só grava se ninguém mudou a tag desde que a pessoa abriu a tela (RNF-DAD-09).
      const { count } = await this.prisma.tag.updateMany({
        where: { id, spaceId, version: input.version },
        data: { name: input.name, nameKey: tagKey(input.name), version: { increment: 1 } },
      });
      if (count === 0) throw TagErrors.versionConflict();
    } catch (error) {
      if (isUniqueViolation(error)) throw TagErrors.nameTaken();
      throw error;
    }
    return toView(await this.prisma.tag.findFirstOrThrow({ where: { id, spaceId }, select }));
  }

  /** Apaga a tag e tira ela de todos os lançamentos. Os lançamentos continuam iguais. */
  async remove(userId: string, id: string): Promise<void> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const { count } = await this.prisma.tag.deleteMany({ where: { id, spaceId } });
    if (count === 0) throw TagErrors.notFound();
  }

  /**
   * Confere que todas as tags são do espaço (para o lançamento). Tag de outra pessoa conta como
   * "não existe": nunca dizemos que o id é de alguém.
   */
  async checkIds(db: Db, spaceId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const found = await db.tag.count({ where: { spaceId, id: { in: ids } } });
    if (found !== ids.length) throw TagErrors.entryTagNotFound();
  }
}

function toView(row: TagRow): TagView {
  return { id: row.id, name: row.name, entryCount: row._count.entries, version: row.version };
}
