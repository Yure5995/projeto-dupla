import { Injectable, Logger } from "@nestjs/common";
import { reserveRunway } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";

import { CASH_ACCOUNT_KINDS } from "../accounts/accounts.schemas";
import { UsageEventsService } from "../analytics/usage-events.service";
import { civilDateToDb, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { PlansService } from "../plans/plans.service";
import { SpacesService } from "../spaces/spaces.service";
import { NetWorthErrors } from "./net-worth.errors";
import { NET_WORTH_ITEM_KINDS, RESERVE_ACCOUNT_KINDS } from "./net-worth.schemas";
import type {
  NetWorthItemKind,
  NetWorthItemView,
  NetWorthView,
  OwedLine,
  RunwayView,
} from "./net-worth.schemas";

const itemKinds = { in: [...NET_WORTH_ITEM_KINDS] };
const select = { id: true, kind: true, name: true, archivedAt: true, version: true } as const;
const cashKinds = new Set<string>(CASH_ACCOUNT_KINDS);

/**
 * Patrimônio (M3-29, RF-PAT-01 e 02): o que a pessoa tem menos o que deve.
 *
 * Tem: contas de dinheiro, investimentos e bens, cada um pelo saldo (soma dos movimentos pagos fora da
 * lixeira, RNF-DAD-03). Deve: o que está em aberto nos cartões (o mesmo "usado" do M2-10), as dívidas do
 * diagnóstico (saldo devedor; sem ele, parcela × parcelas restantes, marcado como estimativa) e o saldo
 * das contas que estão no negativo. Arquivados ficam de fora, como no saldo total das contas.
 */
@Injectable()
export class NetWorthService {
  private readonly logger = new Logger(NetWorthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly usage: UsageEventsService,
    private readonly plans: PlansService,
  ) {}

  async overview(userId: string): Promise<NetWorthView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const [accounts, debts] = await Promise.all([
      this.prisma.account.findMany({
        where: { spaceId, archivedAt: null },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select,
      }),
      this.prisma.debt.findMany({
        where: { spaceId, deletedAt: null },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          kind: true,
          description: true,
          monthlyPayment: true,
          remainingInstallments: true,
          remainingPrincipal: true,
        },
      }),
    ]);
    const sums = await this.balances(
      spaceId,
      accounts.map((a) => a.id),
    );

    let accountsHave = 0n;
    let investmentsHave = 0n;
    let assetsHave = 0n;
    let negative = 0n;
    let cardsOwed = 0n;
    const investments: NetWorthItemView[] = [];
    const assets: NetWorthItemView[] = [];
    const cards: OwedLine[] = [];

    for (const account of accounts) {
      const balance = sums.get(account.id) ?? 0n;
      if (account.kind === "credit_card") {
        // Crédito a mais no cartão (saldo positivo) não vira patrimônio, como não aumenta o limite.
        const used = balance < 0n ? -balance : 0n;
        if (used > 0n) {
          cardsOwed += used;
          cards.push({
            id: account.id,
            name: account.name,
            amount: toCents(used),
            estimated: false,
          });
        }
        continue;
      }
      // Saldo negativo é dívida, de qualquer tipo de conta; o positivo é o que a pessoa tem.
      if (balance < 0n) negative -= balance;
      const positive = balance > 0n ? balance : 0n;
      if (cashKinds.has(account.kind)) accountsHave += positive;
      else if (account.kind === "investment") {
        investmentsHave += positive;
        investments.push(toView(account, balance));
      } else if (account.kind === "asset") {
        assetsHave += positive;
        assets.push(toView(account, balance));
      }
    }

    let debtsOwed = 0n;
    const debtLines = debts.map((debt) => {
      const estimated = debt.remainingPrincipal === null;
      const amount =
        debt.remainingPrincipal ?? debt.monthlyPayment * BigInt(debt.remainingInstallments);
      debtsOwed += amount;
      return {
        id: debt.id,
        kind: debt.kind,
        name: debt.description,
        amount: toCents(amount),
        estimated,
      };
    });

    const have = accountsHave + investmentsHave + assetsHave;
    const owe = cardsOwed + debtsOwed + negative;
    return {
      netWorth: toCents(have - owe),
      have: {
        total: toCents(have),
        accounts: toCents(accountsHave),
        investments: toCents(investmentsHave),
        assets: toCents(assetsHave),
      },
      owe: {
        total: toCents(owe),
        cards: toCents(cardsOwed),
        debts: toCents(debtsOwed),
        negativeAccounts: toCents(negative),
      },
      investments,
      assets,
      cards,
      debts: debtLines,
      hasEstimates: debtLines.some((line) => line.estimated),
    };
  }

  /**
   * Quanto tempo a reserva aguenta sem renda (RF-IDE-78). A conta é do motor. O gasto do mês é o mesmo
   * do comparador (M4-02): média dos 3 meses anteriores, corrigida pelas contas recorrentes.
   */
  async runway(userId: string, today = todayInSaoPaulo()): Promise<RunwayView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const rows = await this.prisma.account.findMany({
      where: { spaceId, archivedAt: null, kind: { in: [...RESERVE_ACCOUNT_KINDS] } },
      select: { id: true, kind: true },
    });
    const sums = await this.balances(
      spaceId,
      rows.map((row) => row.id),
    );
    const expense = await this.plans.monthlyExpense(userId, today);

    let accounts = 0n;
    let investments = 0n;
    for (const row of rows) {
      const balance = sums.get(row.id) ?? 0n;
      if (row.kind === "investment") investments += balance;
      else accounts += balance;
    }
    const { reserve, covers } = reserveRunway({
      balances: rows.map((row) => moneyCentsSchema.parse(toCents(sums.get(row.id) ?? 0n))),
      monthlyExpense: expense.amount,
    });
    return {
      reserve,
      accounts: toCents(accounts),
      investments: toCents(investments),
      monthlyExpense: expense.amount,
      months: expense.months,
      covers,
    };
  }

  /** Cadastra um investimento ou bem (RF-PAT-02). O valor vira o lançamento `opening` da conta. */
  async create(
    userId: string,
    input: { kind: NetWorthItemKind; name: string; value: number; valueDate?: string },
  ): Promise<NetWorthItemView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const today = todayInSaoPaulo();
    const valueDate = input.valueDate ?? today;
    if (valueDate > today) throw NetWorthErrors.valueDateInFuture();
    await this.assertNameFree(spaceId, input.name);

    const last = await this.prisma.account.aggregate({
      where: { spaceId },
      _max: { sortOrder: true },
    });
    const isFirst =
      (await this.prisma.account.count({ where: { spaceId, kind: input.kind } })) === 0;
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
      // Valor zero não vira lançamento: movimento nunca é zero (RNF-DAD-01).
      if (input.value !== 0) {
        const date = civilDateToDb(valueDate);
        await tx.entry.create({
          data: {
            spaceId,
            kind: "opening",
            date,
            paid: true,
            createdByUserId: userId,
            movements: {
              create: { accountId: account.id, amount: BigInt(input.value), cashDate: date },
            },
          },
        });
      }
      return account;
    });
    // Conta o quê, nunca quem nem quanto (RNF-OPE-05).
    await this.usage
      .track("net_worth_item_created", { kind: input.kind, isFirst })
      .catch(() => this.logger.warn("Não foi possível registrar o evento de patrimônio."));
    return toView(row, BigInt(input.value));
  }

  /** Renomear, arquivar ou desarquivar um investimento ou bem. Só grava sobre a versão que a pessoa viu. */
  async update(
    userId: string,
    id: string,
    input: { version: number; name?: string; archived?: boolean },
  ): Promise<NetWorthItemView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const current = await this.prisma.account.findFirst({
      where: { id, spaceId, kind: itemKinds },
      select,
    });
    if (!current) throw NetWorthErrors.notFound();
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
    const { count } = await this.prisma.account.updateMany({
      where: { id, spaceId, kind: itemKinds, version: input.version },
      data: { name: input.name, archivedAt, version: { increment: 1 } },
    });
    if (count === 0) throw NetWorthErrors.versionConflict();

    const row = await this.prisma.account.findFirstOrThrow({ where: { id, spaceId }, select });
    const sums = await this.balances(spaceId, [id]);
    return toView(row, sums.get(id) ?? 0n);
  }

  /** Soma, por conta, dos movimentos de lançamentos pagos e fora da lixeira (a mesma regra das contas). */
  private async balances(spaceId: string, accountIds: string[]): Promise<Map<string, bigint>> {
    if (accountIds.length === 0) return new Map();
    const groups = await this.prisma.movement.groupBy({
      by: ["accountId"],
      where: { accountId: { in: accountIds }, entry: { spaceId, paid: true, deletedAt: null } },
      _sum: { amount: true },
    });
    return new Map(groups.map((g) => [g.accountId, g._sum.amount ?? 0n]));
  }

  /** Mesma regra das contas: dois itens ativos com o mesmo nome confundem a pessoa, de qualquer tipo. */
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
    if (clash) throw NetWorthErrors.nameTaken();
  }
}

function toCents(value: bigint): number {
  const cents = Number(value);
  if (!Number.isSafeInteger(cents)) throw new RangeError("Valor grande demais para centavos.");
  return cents;
}

function toView(
  row: { id: string; kind: string; name: string; archivedAt: Date | null; version: number },
  value: bigint,
): NetWorthItemView {
  return {
    id: row.id,
    kind: row.kind as NetWorthItemKind,
    name: row.name,
    value: toCents(value),
    archived: row.archivedAt !== null,
    version: row.version,
  };
}
