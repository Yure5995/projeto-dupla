import { Injectable, Logger } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { civilDateToDb, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";
import { AccountErrors } from "./accounts.errors";
import { CASH_ACCOUNT_KINDS } from "./accounts.schemas";
import type { AccountView, CashAccountKind } from "./accounts.schemas";

const cashKinds = { in: [...CASH_ACCOUNT_KINDS] };

const select = { id: true, kind: true, name: true, archivedAt: true, version: true } as const;

/**
 * Contas de dinheiro do espaço da pessoa (RF-CTA-01, 02, 05). O saldo nunca é guardado: é sempre a soma
 * dos movimentos pagos que não estão na lixeira (RNF-DAD-03), a mesma regra do `balances()` do motor.
 * Conta com histórico não se apaga, arquiva-se. Toda busca filtra pelo espaço da pessoa.
 */
@Injectable()
export class AccountsService {
  private readonly logger = new Logger(AccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly usage: UsageEventsService,
  ) {}

  /** Contas na ordem e o saldo total, que soma só as não arquivadas (as arquivadas ficam de fora da conta). */
  async list(
    userId: string,
    includeArchived: boolean,
  ): Promise<{ items: AccountView[]; total: number }> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const rows = await this.prisma.account.findMany({
      where: { spaceId, kind: cashKinds, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select,
    });
    const sums = await this.balances(
      spaceId,
      rows.map((r) => r.id),
    );
    const items = rows.map((row) => toView(row, sums.get(row.id) ?? 0n));
    const total = rows
      .filter((row) => row.archivedAt === null)
      .reduce((sum, row) => sum + (sums.get(row.id) ?? 0n), 0n);
    return { items, total: toCents(total) };
  }

  async create(
    userId: string,
    input: { kind: CashAccountKind; name: string; openingBalance: number; openingDate?: string },
  ): Promise<AccountView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const today = todayInSaoPaulo();
    const openingDate = input.openingDate ?? today;
    if (openingDate > today) throw AccountErrors.openingDateInFuture();
    await this.assertNameFree(spaceId, input.name);

    const last = await this.prisma.account.aggregate({
      where: { spaceId },
      _max: { sortOrder: true },
      _count: { _all: true },
    });
    const row = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.create({
        data: {
          spaceId,
          kind: input.kind,
          name: input.name,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
        },
        select,
      });
      // Saldo inicial zero não vira lançamento: movimento nunca é zero (RNF-DAD-01).
      if (input.openingBalance !== 0) {
        const date = civilDateToDb(openingDate);
        await tx.entry.create({
          data: {
            spaceId,
            kind: "opening",
            date,
            paid: true,
            createdByUserId: userId,
            movements: {
              create: {
                accountId: account.id,
                amount: BigInt(input.openingBalance),
                cashDate: date,
              },
            },
          },
        });
      }
      return account;
    });
    // Métrica "% que cadastra 1 conta" (seção 8, hipótese Confiança): conta o quê, nunca quem.
    await this.usage
      .track("account_created", {
        kind: input.kind,
        isFirst: last._count._all === 0,
        hasOpeningBalance: input.openingBalance !== 0,
      })
      .catch(() => this.logger.warn("Não foi possível registrar o evento de criação de conta."));
    return toView(row, BigInt(input.openingBalance));
  }

  async update(
    userId: string,
    id: string,
    input: { version: number; name?: string; archived?: boolean },
  ): Promise<AccountView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const current = await this.prisma.account.findFirst({
      where: { id, spaceId, kind: cashKinds },
      select,
    });
    if (!current) throw AccountErrors.notFound();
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
    // Só grava se ninguém mudou a conta desde que a pessoa abriu a tela (RNF-DAD-09).
    const { count } = await this.prisma.account.updateMany({
      where: { id, spaceId, version: input.version },
      data: { name: input.name, archivedAt, version: { increment: 1 } },
    });
    if (count === 0) throw AccountErrors.versionConflict();

    const row = await this.prisma.account.findFirstOrThrow({ where: { id, spaceId }, select });
    const sums = await this.balances(spaceId, [id]);
    return toView(row, sums.get(id) ?? 0n);
  }

  /** Soma, por conta, dos movimentos de lançamentos pagos e fora da lixeira. Feita no banco, em `bigint`. */
  private async balances(spaceId: string, accountIds: string[]): Promise<Map<string, bigint>> {
    if (accountIds.length === 0) return new Map();
    const groups = await this.prisma.movement.groupBy({
      by: ["accountId"],
      where: { accountId: { in: accountIds }, entry: { spaceId, paid: true, deletedAt: null } },
      _sum: { amount: true },
    });
    return new Map(groups.map((g) => [g.accountId, g._sum.amount ?? 0n]));
  }

  /** Duas contas ativas com o mesmo nome confundem a pessoa; maiúsculas e minúsculas contam igual. */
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
    if (clash) throw AccountErrors.nameTaken();
  }
}

function toCents(value: bigint): number {
  const cents = Number(value);
  if (!Number.isSafeInteger(cents)) throw new RangeError("Saldo grande demais para centavos.");
  return cents;
}

function toView(
  row: { id: string; kind: string; name: string; archivedAt: Date | null; version: number },
  balance: bigint,
): AccountView {
  return {
    id: row.id,
    kind: row.kind as CashAccountKind,
    name: row.name,
    balance: toCents(balance),
    archived: row.archivedAt !== null,
    version: row.version,
  };
}
