import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";
import { CardErrors } from "./cards.errors";
import type { CardView } from "./cards.schemas";

const select = {
  id: true,
  name: true,
  archivedAt: true,
  version: true,
  card: { select: { creditLimit: true, closingDay: true, dueDay: true } },
} as const;

type CardRow = {
  id: string;
  name: string;
  archivedAt: Date | null;
  version: number;
  card: { creditLimit: bigint; closingDay: number; dueDay: number } | null;
};

export interface NewCard {
  name: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
}

export interface CardChanges {
  version: number;
  name?: string;
  creditLimit?: number;
  closingDay?: number;
  dueDay?: number;
  archived?: boolean;
}

/**
 * Cartões do espaço da pessoa (RF-CAR-01). Um cartão é uma conta do tipo `credit_card` (a mesma tabela
 * das contas do M2-03, para a compra e a fatura apontarem para uma conta) com uma linha em `card_settings`.
 * A versão da conta vale para o cartão inteiro: mudar o nome ou os dias sobe a mesma versão.
 * O cartão fica de fora do saldo total e da lista de contas; a dívida dele aparece na fatura (M2-10).
 * Mudar os dias vale para as faturas que ainda vão ser criadas; as que já existem guardam as datas delas.
 */
@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  spaceOf(userId: string): Promise<string> {
    return this.spaces.personalSpaceId(userId);
  }

  async list(userId: string, includeArchived: boolean): Promise<{ items: CardView[] }> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const rows = await this.prisma.account.findMany({
      where: { spaceId, kind: "credit_card", ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select,
    });
    return { items: rows.map(toView) };
  }

  async create(userId: string, input: NewCard): Promise<CardView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    await this.assertNameFree(spaceId, input.name);
    const last = await this.prisma.account.aggregate({
      where: { spaceId },
      _max: { sortOrder: true },
    });
    const row = await this.prisma.account.create({
      data: {
        spaceId,
        kind: "credit_card",
        name: input.name,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        card: {
          create: {
            creditLimit: BigInt(input.creditLimit),
            closingDay: input.closingDay,
            dueDay: input.dueDay,
          },
        },
      },
      select,
    });
    return toView(row);
  }

  async update(userId: string, id: string, input: CardChanges): Promise<CardView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const current = await this.prisma.account.findFirst({
      where: { id, spaceId, kind: "credit_card" },
      select,
    });
    if (!current) throw CardErrors.notFound();
    const unarchiving = input.archived === false && current.archivedAt !== null;
    const renaming =
      input.name !== undefined && input.name.toLowerCase() !== current.name.toLowerCase();
    if (renaming || unarchiving) await this.assertNameFree(spaceId, input.name ?? current.name, id);

    const archivedAt =
      input.archived === undefined
        ? undefined
        : input.archived
          ? (current.archivedAt ?? new Date())
          : null;
    const settingsChanged =
      input.creditLimit !== undefined ||
      input.closingDay !== undefined ||
      input.dueDay !== undefined;

    await this.prisma.$transaction(async (tx) => {
      // Só grava se ninguém mudou o cartão desde que a pessoa abriu a tela (RNF-DAD-09).
      const { count } = await tx.account.updateMany({
        where: { id, spaceId, kind: "credit_card", version: input.version },
        data: { name: input.name, archivedAt, version: { increment: 1 } },
      });
      if (count === 0) throw CardErrors.versionConflict();
      if (settingsChanged) {
        await tx.cardSettings.update({
          where: { accountId: id },
          data: {
            creditLimit: input.creditLimit === undefined ? undefined : BigInt(input.creditLimit),
            closingDay: input.closingDay,
            dueDay: input.dueDay,
            version: { increment: 1 },
          },
        });
      }
    });

    const row = await this.prisma.account.findFirstOrThrow({ where: { id, spaceId }, select });
    return toView(row);
  }

  /** Mesma regra das contas (M2-03): dois nomes iguais ativos confundem; maiúsculas e minúsculas contam igual. */
  private async assertNameFree(spaceId: string, name: string, exceptId?: string): Promise<void> {
    const clash = await this.prisma.account.findFirst({
      where: {
        spaceId,
        archivedAt: null,
        name: { equals: name, mode: "insensitive" },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw CardErrors.nameTaken();
  }
}

function toCents(value: bigint): number {
  const cents = Number(value);
  if (!Number.isSafeInteger(cents)) throw new RangeError("Limite grande demais para centavos.");
  return cents;
}

function toView(row: CardRow): CardView {
  // Todo cartão nasce com `card_settings` na mesma transação; sem ela, o dado está quebrado.
  if (!row.card) throw new Error(`Cartão ${row.id} sem limite e dias cadastrados.`);
  return {
    id: row.id,
    name: row.name,
    creditLimit: toCents(row.card.creditLimit),
    closingDay: row.card.closingDay,
    dueDay: row.card.dueDay,
    archived: row.archivedAt !== null,
    version: row.version,
  };
}
