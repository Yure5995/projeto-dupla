import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";
import { CategoryErrors } from "./categories.errors";
import type { CategoryView } from "./categories.schemas";

interface CategoryRow {
  id: string;
  parentId: string | null;
  kind: "expense" | "income";
  name: string;
  systemKey: string | null;
  icon: string | null;
  color: string | null;
  hiddenAt: Date | null;
  version: number;
}

const select = {
  id: true,
  parentId: true,
  kind: true,
  name: true,
  systemKey: true,
  icon: true,
  color: true,
  hiddenAt: true,
  version: true,
} as const;

/**
 * Categorias e subcategorias do espaço da pessoa (RF-CAT-01..03). Nunca se apaga uma categoria: ela é
 * ocultada, para os lançamentos antigos continuarem com ela. Toda busca filtra pelo espaço da pessoa.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  /** Árvore de categorias: principais na ordem, cada uma com as subcategorias. Inclui as ocultas, marcadas. */
  async list(userId: string): Promise<CategoryView[]> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const rows = await this.prisma.category.findMany({
      where: { spaceId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select,
    });
    const views = new Map(rows.map((row) => [row.id, toView(row)]));
    const roots: CategoryView[] = [];
    for (const row of rows) {
      const view = views.get(row.id)!;
      const parent = row.parentId ? views.get(row.parentId) : undefined;
      if (parent) parent.children.push(view);
      else roots.push(view);
    }
    return roots;
  }

  async create(
    userId: string,
    input: {
      name: string;
      kind?: "expense" | "income";
      parentId?: string;
      icon?: string;
      color?: string;
    },
  ): Promise<CategoryView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    let kind = input.kind;
    if (input.parentId) {
      const parent = await this.prisma.category.findFirst({
        where: { id: input.parentId, spaceId },
        select: { kind: true, parentId: true },
      });
      // Principal de outra pessoa conta como "não existe": nunca dizemos que o id é de alguém.
      if (!parent) throw CategoryErrors.notFound();
      if (parent.parentId !== null || (kind !== undefined && kind !== parent.kind)) {
        throw CategoryErrors.invalidParent();
      }
      kind = parent.kind;
    }
    const parentId = input.parentId ?? null;
    await this.assertNameFree(spaceId, parentId, kind!, input.name);

    const last = await this.prisma.category.aggregate({
      where: { spaceId, parentId, kind },
      _max: { sortOrder: true },
    });
    const row = await this.prisma.category.create({
      data: {
        spaceId,
        parentId,
        kind: kind!,
        name: input.name,
        icon: input.icon ?? null,
        color: input.color ?? null,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
      select,
    });
    return toView(row);
  }

  async update(
    userId: string,
    id: string,
    input: {
      version: number;
      name?: string;
      icon?: string | null;
      color?: string | null;
      hidden?: boolean;
    },
  ): Promise<CategoryView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const current = await this.prisma.category.findFirst({ where: { id, spaceId }, select });
    if (!current) throw CategoryErrors.notFound();
    if (input.name !== undefined && input.name.toLowerCase() !== current.name.toLowerCase()) {
      await this.assertNameFree(spaceId, current.parentId, current.kind, input.name, id);
    }

    const hiddenAt =
      input.hidden === undefined
        ? undefined
        : input.hidden
          ? (current.hiddenAt ?? new Date())
          : null;
    // Só grava se ninguém mudou a categoria desde que a pessoa abriu a tela (RNF-DAD-09).
    const { count } = await this.prisma.category.updateMany({
      where: { id, spaceId, version: input.version },
      data: {
        name: input.name,
        icon: input.icon,
        color: input.color,
        hiddenAt,
        version: { increment: 1 },
      },
    });
    if (count === 0) throw CategoryErrors.versionConflict();

    const row = await this.prisma.category.findFirstOrThrow({ where: { id, spaceId }, select });
    return toView(row);
  }

  /** Nome repetido entre irmãs do mesmo tipo confunde a pessoa; maiúsculas e minúsculas contam igual. */
  private async assertNameFree(
    spaceId: string,
    parentId: string | null,
    kind: "expense" | "income",
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await this.prisma.category.findFirst({
      where: {
        spaceId,
        parentId,
        kind,
        name: { equals: name, mode: "insensitive" },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw CategoryErrors.nameTaken();
  }
}

function toView(row: CategoryRow): CategoryView {
  return {
    id: row.id,
    parentId: row.parentId,
    kind: row.kind,
    name: row.name,
    systemKey: row.systemKey,
    icon: row.icon,
    color: row.color,
    hidden: row.hiddenAt !== null,
    version: row.version,
    children: [],
  };
}
