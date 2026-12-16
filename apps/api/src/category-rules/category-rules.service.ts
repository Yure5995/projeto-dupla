import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { Prisma } from "../generated/prisma/client";
import { SpacesService } from "../spaces/spaces.service";
import { RuleErrors } from "./category-rules.errors";
import { normalizeDescription } from "./category-rules.schemas";
import type { CreateRuleInput, RuleView, UpdateRuleInput } from "./category-rules.schemas";

/** Mais que isso já não é regra, é bagunça; e a sugestão confere todas para cada linha. */
export const MAX_RULES = 500;
/** Quantos lançamentos antigos, no máximo, entram na conta do "o que você já usou". */
const HISTORY_LIMIT = 5_000;
const HISTORY_CHUNK = 500;

type Db = Prisma.TransactionClient | PrismaService;
type Kind = "income" | "expense";

export interface SuggestionInput {
  description: string | null;
  kind: Kind;
}

/** De onde veio a sugestão: de uma regra da pessoa ou do que ela já usou para a mesma descrição. */
export interface Suggestion {
  categoryId: string;
  source: "rule" | "history";
}

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

const toView = (row: Prisma.CategoryRuleGetPayload<object>): RuleView => ({
  id: row.id,
  pattern: row.pattern,
  categoryId: row.categoryId,
  version: row.version,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/**
 * Regras de categoria (M3-17, RF-LAN-11) e a sugestão de categoria das linhas importadas (RF-LAN-04).
 * A pessoa sempre confirma ou corrige: a sugestão nunca entra sem passar pela prévia.
 */
@Injectable()
export class CategoryRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  async list(userId: string): Promise<{ items: RuleView[] }> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const rows = await this.prisma.categoryRule.findMany({
      where: { spaceId },
      orderBy: [{ pattern: "asc" }],
    });
    return { items: rows.map(toView) };
  }

  async create(userId: string, input: CreateRuleInput): Promise<RuleView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    await this.checkCategory(spaceId, input.categoryId);
    if ((await this.prisma.categoryRule.count({ where: { spaceId } })) >= MAX_RULES) {
      throw RuleErrors.tooMany();
    }
    try {
      const row = await this.prisma.categoryRule.create({
        data: { spaceId, pattern: input.pattern, categoryId: input.categoryId },
      });
      return toView(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw RuleErrors.ruleExists();
      throw error;
    }
  }

  async update(userId: string, id: string, input: UpdateRuleInput): Promise<RuleView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const current = await this.prisma.categoryRule.findFirst({ where: { id, spaceId } });
    if (!current) throw RuleErrors.notFound();
    if (input.categoryId !== undefined && input.categoryId !== current.categoryId) {
      await this.checkCategory(spaceId, input.categoryId);
    }
    let count: number;
    try {
      ({ count } = await this.prisma.categoryRule.updateMany({
        where: { id, spaceId, version: input.version },
        data: {
          ...(input.pattern !== undefined ? { pattern: input.pattern } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          version: { increment: 1 },
        },
      }));
    } catch (error) {
      if (isUniqueViolation(error)) throw RuleErrors.ruleExists();
      throw error;
    }
    if (count === 0) throw RuleErrors.versionConflict();
    return toView(await this.prisma.categoryRule.findUniqueOrThrow({ where: { id } }));
  }

  async remove(userId: string, id: string): Promise<void> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const deleted = await this.prisma.categoryRule.deleteMany({ where: { id, spaceId } });
    if (deleted.count === 0) throw RuleErrors.notFound();
  }

  /**
   * A categoria sugerida para cada linha, na mesma ordem (`null` quando não há o que sugerir).
   * 1. Regra da pessoa cujo trecho aparece na descrição, palavra inteira; a de trecho mais longo ganha
   *    (empate: a mudada por último).
   * 2. Senão, a categoria que a pessoa mais usou em lançamentos com a mesma descrição (empate: a mais recente).
   * Nos dois, só vale categoria visível e do mesmo tipo da linha (gasto ou entrada).
   */
  async suggest(db: Db, spaceId: string, lines: SuggestionInput[]): Promise<(Suggestion | null)[]> {
    if (lines.every((line) => line.description === null)) return lines.map(() => null);

    const categories = await db.category.findMany({
      where: { spaceId, hiddenAt: null },
      select: { id: true, kind: true },
    });
    const kindOf = new Map(categories.map((c) => [c.id, c.kind as Kind]));
    const rules = (
      await db.categoryRule.findMany({
        where: { spaceId },
        select: { pattern: true, categoryId: true, updatedAt: true },
      })
    ).sort(
      (a, b) =>
        b.pattern.length - a.pattern.length || b.updatedAt.getTime() - a.updatedAt.getTime(),
    );
    const history = await this.history(db, spaceId, lines);

    return lines.map((line): Suggestion | null => {
      if (line.description === null) return null;
      const text = normalizeDescription(line.description);
      const padded = ` ${text} `;
      const rule = rules.find(
        (r) => kindOf.get(r.categoryId) === line.kind && padded.includes(` ${r.pattern} `),
      );
      if (rule) return { categoryId: rule.categoryId, source: "rule" };

      let best: { categoryId: string; count: number } | null = null;
      // O mapa guarda as categorias na ordem do lançamento mais recente para o mais antigo.
      for (const [categoryId, count] of history.get(`${line.kind}\n${text}`) ?? []) {
        if (kindOf.get(categoryId) !== line.kind) continue;
        if (best === null || count > best.count) best = { categoryId, count };
      }
      return best ? { categoryId: best.categoryId, source: "history" } : null;
    });
  }

  /** Quantas vezes cada categoria foi usada para cada descrição (normalizada) e tipo. */
  private async history(
    db: Db,
    spaceId: string,
    lines: SuggestionInput[],
  ): Promise<Map<string, Map<string, number>>> {
    const descriptions = [
      ...new Set(lines.flatMap((l) => (l.description === null ? [] : [l.description]))),
    ];
    const result = new Map<string, Map<string, number>>();
    let read = 0;
    for (let i = 0; i < descriptions.length && read < HISTORY_LIMIT; i += HISTORY_CHUNK) {
      const rows = await db.entry.findMany({
        where: {
          spaceId,
          deletedAt: null,
          kind: { in: ["income", "expense"] },
          description: { in: descriptions.slice(i, i + HISTORY_CHUNK) },
        },
        select: { kind: true, description: true, categories: { select: { categoryId: true } } },
        orderBy: [{ date: "desc" }, { id: "desc" }],
        take: HISTORY_LIMIT - read,
      });
      read += rows.length;
      for (const row of rows) {
        // Lançamento dividido em várias categorias não diz qual é "a" categoria da descrição.
        const only = row.categories.length === 1 ? row.categories[0] : undefined;
        if (row.description === null || only === undefined) continue;
        const key = `${row.kind}\n${normalizeDescription(row.description)}`;
        const counts = result.get(key) ?? new Map<string, number>();
        counts.set(only.categoryId, (counts.get(only.categoryId) ?? 0) + 1);
        result.set(key, counts);
      }
    }
    return result;
  }

  private async checkCategory(spaceId: string, categoryId: string): Promise<void> {
    const category = await this.prisma.category.findFirst({
      where: { id: categoryId, spaceId },
      select: { hiddenAt: true },
    });
    // Categoria de outra pessoa conta como "não existe".
    if (!category) throw RuleErrors.categoryNotFound();
    if (category.hiddenAt) throw RuleErrors.categoryHidden();
  }
}
