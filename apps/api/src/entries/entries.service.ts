import { Injectable } from "@nestjs/common";
import { storeKey } from "@rumo/tipos";
import type { EntryItemView, EntryStoreView } from "@rumo/tipos";

import { UsageEventsService } from "../analytics/usage-events.service";
import type { ApiError } from "../common/api-error";
import { civilDateToDb, todayInSaoPaulo } from "../common/civil-date";
import { notesContext } from "../common/crypto/encrypted-fields";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import type { Prisma } from "../generated/prisma/client";
import { SpacesService } from "../spaces/spaces.service";
import { TagsService } from "../tags/tags.service";
import { entriesCsv, type ExportRow } from "./entries-export";
import { EntryErrors } from "./entries.errors";
import type { EntryKind, EntryView } from "./entries.schemas";

export type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];
type Db = Tx | PrismaService;

/** Uma linha da divisão em categorias (RF-LAN-10), em centavos positivos. */
export interface CategoryLine {
  categoryId: string;
  amount: number;
}

export interface NewEntry {
  kind: "income" | "expense";
  amount: number;
  date: string;
  accountId: string;
  categoryId?: string;
  /** Divisão em várias categorias, no lugar de `categoryId`. */
  categories?: CategoryLine[];
  description?: string;
  notes?: string;
  paid?: boolean;
  dueOn?: string;
  tagIds?: string[];
  /** Loja e itens da compra (#441), só em gasto. */
  storeName?: string;
  items?: EntryItemView[];
}

export interface EntryChanges {
  version: number;
  amount?: number;
  date?: string;
  accountId?: string;
  categoryId?: string | null;
  categories?: CategoryLine[];
  description?: string | null;
  notes?: string | null;
  paid?: boolean;
  dueOn?: string | null;
  tagIds?: string[];
  storeName?: string | null;
  items?: EntryItemView[];
}

export interface NewTransfer {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  date: string;
  description?: string;
  notes?: string;
}

/** Estorno ou crédito na fatura do cartão (M2-11, RF-CAR-06), em centavos e positivo. */
export interface NewInvoiceCredit {
  cardId: string;
  invoiceId: string;
  amount: number;
  date: string;
  description: string;
}

export interface TransferChanges {
  version: number;
  fromAccountId?: string;
  toAccountId?: string;
  amount?: number;
  date?: string;
  description?: string | null;
  notes?: string | null;
}

export interface NewAdjustment {
  /** Saldo que o banco mostra, em centavos. */
  balance: number;
  date?: string;
  notes?: string;
}

/** Tipos que vão para a lixeira e voltam por `/v1/entries`. A abertura de conta não sai. */
const TRASHABLE: EntryKind[] = ["income", "expense", "transfer", "adjustment"];

/** Modelo que a conta recorrente usa para gerar os lançamentos. */
export interface EntryTemplate {
  recurrenceId: string;
  kind: "income" | "expense";
  amount: number;
  accountId: string;
  categoryId: string | null;
  description: string | null;
}

export interface ListFilter {
  from?: string;
  to?: string;
  accountId?: string;
  tagId?: string;
  recurrenceId?: string;
  trash: boolean;
  /** Texto na descrição ou no nome da categoria (RF-BUS-01). */
  q?: string;
  /** Faixa do valor do lançamento, em centavos positivos (RF-BUS-01). */
  amountMin?: number;
  amountMax?: number;
  limit: number;
  cursor?: string;
}

export type ExportFilter = Pick<ListFilter, "from" | "to" | "accountId">;

/** Mais que isso num arquivo só pesa no servidor e na planilha: a pessoa escolhe um período menor. */
export const MAX_EXPORT_ROWS = 50_000;

/** Limite de lojas por espaço, como o das tags: uma lista sem fim não ajuda ninguém a escolher. */
export const MAX_STORES_PER_SPACE = 500;

const include = {
  movements: { select: { accountId: true, amount: true, cashDate: true }, orderBy: { id: "asc" } },
  categories: { select: { categoryId: true, amount: true }, orderBy: { id: "asc" } },
  tags: { select: { tagId: true }, orderBy: { tagId: "asc" } },
  store: { select: { id: true, name: true } },
  items: {
    select: { name: true, quantityMilli: true, unitPrice: true },
    orderBy: { position: "asc" },
  },
  installmentPurchase: { select: { installmentCount: true } },
} as const;

type EntryRow = {
  id: string;
  recurrenceId: string | null;
  installmentNumber: number | null;
  installmentPurchase: { installmentCount: number } | null;
  kind: EntryKind;
  date: Date;
  description: string | null;
  notesCiphertext: Uint8Array | null;
  paid: boolean;
  dueOn: Date | null;
  deletedAt: Date | null;
  version: number;
  movements: { accountId: string; amount: bigint; cashDate: Date }[];
  categories: { categoryId: string; amount: bigint }[];
  tags: { tagId: string }[];
  store: EntryStoreView | null;
  items: { name: string; quantityMilli: number; unitPrice: bigint }[];
};

/** Campos da transferência que entram no histórico de mudanças. */
type TransferSnapshot = {
  amount: number;
  date: string;
  fromAccountId: string;
  toAccountId: string | null;
  description: string | null;
};

/** Campos que entram no histórico de mudanças (RNF-DAD-10). A observação entra só como "mudou". */
type Snapshot = {
  amount: number;
  date: string;
  accountId: string;
  categoryId: string | null;
  description: string | null;
  paid: boolean;
  dueOn: string | null;
};

/**
 * Lançamentos (RF-LAN-01, 02, 07). Cada lançamento de gasto ou entrada tem um movimento na conta, com o
 * sinal do tipo (RNF-DAD-01), e uma linha de categoria. Apagar manda para a lixeira (RNF-DAD-10); toda
 * mudança grava quem, quando, valor antigo e novo. Toda busca filtra pelo espaço da pessoa.
 *
 * `createInTx` é o ponto de entrada para outras áreas (a compra no cartão do M2-09 passa a fatura).
 */
@Injectable()
export class EntriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly cipher: FieldCipher,
    private readonly usage: UsageEventsService,
    private readonly tags: TagsService,
  ) {}

  spaceOf(userId: string): Promise<string> {
    return this.spaces.personalSpaceId(userId);
  }

  /**
   * Cria dentro de uma transação já aberta. Sem `invoiceId`, recusa cartão: compra no cartão precisa da
   * fatura certa, que é a área do cartão (M2-09) que escolhe. Ela também passa a data de caixa (o
   * vencimento da fatura) e, na compra parcelada, a compra e o número da parcela.
   */
  async createInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    input: NewEntry,
    options: {
      invoiceId?: string;
      cashDate?: string;
      installment?: { purchaseId: string; number: number };
    } = {},
  ): Promise<EntryView> {
    await this.checkAccount(
      tx,
      spaceId,
      input.accountId,
      options.invoiceId !== undefined ? "allowed" : EntryErrors.cardNeedsInvoice,
    );
    const lines = splitOf(input.amount, input.categoryId, input.categories);
    for (const line of lines) await this.checkCategory(tx, spaceId, line.categoryId, input.kind);
    const tagIds = input.tagIds ?? [];
    await this.tags.checkIds(tx, spaceId, tagIds);
    checkPurchase(input.kind, input);
    const storeId = input.storeName ? await this.storeId(tx, spaceId, input.storeName) : null;
    const items = input.items ?? [];

    const paid = input.paid ?? true;
    const signed = signedAmount(input.kind, input.amount);
    const row = await tx.entry.create({
      data: {
        spaceId,
        kind: input.kind,
        date: civilDateToDb(input.date),
        description: input.description ?? null,
        notesCiphertext: input.notes ? this.encryptNotes(spaceId, input.notes) : null,
        paid,
        dueOn: input.dueOn ? civilDateToDb(input.dueOn) : null,
        installmentPurchaseId: options.installment?.purchaseId ?? null,
        installmentNumber: options.installment?.number ?? null,
        createdByUserId: userId,
        movements: {
          create: {
            accountId: input.accountId,
            amount: signed,
            cashDate: civilDateToDb(
              options.cashDate ?? cashDate(input.date, paid, input.dueOn ?? null),
            ),
            invoiceId: options.invoiceId ?? null,
          },
        },
        categories:
          lines.length > 0
            ? { create: lines.map((l) => ({ categoryId: l.categoryId, amount: BigInt(l.amount) })) }
            : undefined,
        tags: tagIds.length > 0 ? { create: tagIds.map((tagId) => ({ tagId })) } : undefined,
        storeId,
        items: items.length > 0 ? { create: itemRows(items) } : undefined,
      },
      include,
    });
    const view = this.toView(spaceId, row);
    const created = diff(null, snapshot(view));
    if (view.categories.length > 1) created.categories = [null, view.categories];
    if (view.tagIds.length > 0) created.tagIds = [null, view.tagIds];
    if (view.store) created.store = [null, view.store.name];
    if (view.items.length > 0) created.items = [null, view.items];
    await this.audit(tx, spaceId, userId, row.id, "create", created);
    return view;
  }

  /** Confere conta e categoria do modelo de uma conta recorrente, com as mesmas regras do lançamento. */
  async checkTemplate(
    db: Db,
    spaceId: string,
    template: { kind: "income" | "expense"; accountId: string; categoryId?: string | null },
  ): Promise<void> {
    await this.checkAccount(db, spaceId, template.accountId, EntryErrors.cardNeedsInvoice);
    if (template.categoryId) {
      await this.checkCategory(db, spaceId, template.categoryId, template.kind);
    }
  }

  /**
   * Gera os lançamentos de uma conta recorrente (RNF-DAD-08), um por data, todos "a pagar" com vencimento
   * na própria data. Pula datas que a recorrência já tem: o índice único (recorrência, data) garante que
   * nunca há dois. Quem chama trava a linha da recorrência. Devolve quantos criou.
   */
  async generateInTx(
    tx: Tx,
    spaceId: string,
    template: EntryTemplate,
    dates: string[],
  ): Promise<number> {
    if (dates.length === 0) return 0;
    const existing = await tx.entry.findMany({
      where: {
        recurrenceId: template.recurrenceId,
        occurrenceDate: { in: dates.map(civilDateToDb) },
      },
      select: { occurrenceDate: true },
    });
    const taken = new Set(existing.map((e) => dateOf(e.occurrenceDate!)));
    let created = 0;
    for (const date of dates) {
      if (taken.has(date)) continue;
      const day = civilDateToDb(date);
      const row = await tx.entry.create({
        data: {
          spaceId,
          kind: template.kind,
          date: day,
          description: template.description,
          paid: false,
          dueOn: day,
          recurrenceId: template.recurrenceId,
          occurrenceDate: day,
          movements: {
            create: {
              accountId: template.accountId,
              amount: signedAmount(template.kind, template.amount),
              cashDate: day,
            },
          },
          categories: template.categoryId
            ? { create: { categoryId: template.categoryId, amount: BigInt(template.amount) } }
            : undefined,
        },
        include,
      });
      // Sem pessoa: quem cria é o agendador (ou a criação da recorrência, que fica no histórico dela).
      await this.audit(
        tx,
        spaceId,
        null,
        row.id,
        "create",
        diff(null, snapshot(this.toView(spaceId, row))),
      );
      created++;
    }
    return created;
  }

  /**
   * Evento de uso do lançamento que a pessoa fez ou confirmou (seção 8: "tempo até o 1º lançamento" e "lança em 3 semanas").
   * Conta o quê, nunca quem: no primeiro, vai só quantos dias depois do cadastro. `assistant` é o gasto
   * proposto na conversa e confirmado pela pessoa (M5-07).
   */
  async trackCreated(
    userId: string,
    spaceId: string,
    entry: EntryView,
    source: "manual" | "assistant" = "manual",
  ): Promise<void> {
    const count = await this.prisma.entry.count({
      where: { spaceId, kind: { in: ["income", "expense"] } },
    });
    const isFirst = count === 1;
    let daysSinceSignup: number | null = null;
    if (isFirst) {
      const user = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { createdAt: true },
      });
      daysSinceSignup = Math.floor((Date.now() - user.createdAt.getTime()) / 86_400_000);
    }
    await this.usage.track("entry_created", {
      kind: entry.kind,
      paid: entry.paid,
      hasCategory: entry.categoryId !== null,
      source,
      isFirst,
      daysSinceSignup,
    });
  }

  async get(userId: string, id: string): Promise<EntryView> {
    const spaceId = await this.spaceOf(userId);
    const row = await this.prisma.entry.findFirst({ where: { id, spaceId }, include });
    if (!row) throw EntryErrors.notFound();
    return this.toView(spaceId, row);
  }

  async list(
    userId: string,
    filter: ListFilter,
  ): Promise<{ items: EntryView[]; nextCursor: string | null }> {
    const spaceId = await this.spaceOf(userId);
    const after = filter.cursor ? decodeCursor(filter.cursor) : undefined;
    const rows = await this.prisma.entry.findMany({
      where: {
        spaceId,
        deletedAt: filter.trash ? { not: null } : null,
        ...(filter.from || filter.to
          ? {
              date: {
                ...(filter.from ? { gte: civilDateToDb(filter.from) } : {}),
                ...(filter.to ? { lte: civilDateToDb(filter.to) } : {}),
              },
            }
          : {}),
        ...(filter.accountId ? { movements: { some: { accountId: filter.accountId } } } : {}),
        ...(filter.tagId ? { tags: { some: { tagId: filter.tagId } } } : {}),
        ...(filter.recurrenceId ? { recurrenceId: filter.recurrenceId } : {}),
        ...(after
          ? {
              OR: [
                { date: { lt: civilDateToDb(after.date) } },
                { date: civilDateToDb(after.date), id: { lt: after.id } },
              ],
            }
          : {}),
        ...searchWhere(filter),
      },
      orderBy: [{ date: "desc" }, { id: "desc" }],
      take: filter.limit + 1,
      include,
    });
    const page = rows.slice(0, filter.limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => this.toView(spaceId, row)),
      nextCursor:
        rows.length > filter.limit && last ? encodeCursor(dateOf(last.date), last.id) : null,
    };
  }

  /**
   * CSV com os lançamentos do espaço (RF-LAN-12), do mais antigo para o mais novo, sem os da lixeira.
   * Com `accountId`, só os que mexem nessa conta; conta de outro espaço não acha nada.
   */
  async exportCsv(userId: string, filter: ExportFilter): Promise<string> {
    const spaceId = await this.spaceOf(userId);
    const [rows, accounts, categories] = await Promise.all([
      this.prisma.entry.findMany({
        where: {
          spaceId,
          deletedAt: null,
          ...(filter.from || filter.to
            ? {
                date: {
                  ...(filter.from ? { gte: civilDateToDb(filter.from) } : {}),
                  ...(filter.to ? { lte: civilDateToDb(filter.to) } : {}),
                },
              }
            : {}),
          ...(filter.accountId ? { movements: { some: { accountId: filter.accountId } } } : {}),
        },
        orderBy: [{ date: "asc" }, { id: "asc" }],
        take: MAX_EXPORT_ROWS + 1,
        include,
      }),
      this.prisma.account.findMany({ where: { spaceId }, select: { id: true, name: true } }),
      this.prisma.category.findMany({ where: { spaceId }, select: { id: true, name: true } }),
    ]);
    if (rows.length > MAX_EXPORT_ROWS) throw EntryErrors.exportTooLarge();
    const accountName = new Map(accounts.map((a) => [a.id, a.name]));
    const categoryName = new Map(categories.map((c) => [c.id, c.name]));
    const exportRows: ExportRow[] = rows.map((row) => {
      const view = this.toView(spaceId, row);
      const signed =
        row.kind === "transfer"
          ? view.amount
          : view.movements.reduce((total, m) => total + m.amount, 0);
      return {
        date: view.date,
        kind: view.kind,
        amount: signed,
        account: accountName.get(view.accountId) ?? "",
        toAccount: view.toAccountId ? (accountName.get(view.toAccountId) ?? "") : null,
        category: view.categoryId ? (categoryName.get(view.categoryId) ?? null) : null,
        description: view.description,
        paid: view.paid,
        dueOn: view.dueOn,
      };
    });
    return entriesCsv(exportRows);
  }

  /** Contas do mês por vencimento. Compras e parcelas no cartão aparecem na fatura. */
  async listCalendar(
    userId: string,
    query: { month: string; limit: number; cursor?: string | undefined },
  ) {
    const spaceId = await this.spaceOf(userId);
    const start = civilDateToDb(`${query.month}-01`);
    const end = new Date(start);
    end.setUTCMonth(end.getUTCMonth() + 1);
    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    const after = cursor ? civilDateToDb(cursor.date) : null;
    if (
      after &&
      (!Number.isFinite(after.getTime()) ||
        after < start ||
        after >= end ||
        dateOf(after) !== cursor?.date)
    ) {
      throw EntryErrors.invalidCursor();
    }

    const rows = await this.prisma.entry.findMany({
      where: {
        ...calendarFilter(spaceId),
        dueOn: { gte: start, lt: end },
        ...(cursor && after
          ? { OR: [{ dueOn: { gt: after } }, { dueOn: after, id: { gt: cursor.id } }] }
          : {}),
      },
      orderBy: [{ dueOn: "asc" }, { id: "asc" }],
      take: query.limit + 1,
      include,
    });
    const today = todayInSaoPaulo();
    const items = rows.slice(0, query.limit).map((row) => {
      const entry = this.toView(spaceId, row);
      const dueOn = dateOf(row.dueOn!);
      return {
        id: entry.id,
        kind: entry.kind,
        description: entry.description,
        amount: entry.amount,
        dueOn,
        status: entry.paid ? "paid" : dueOn < today ? "overdue" : "pending",
        paidOn: entry.paid ? dateOf(row.movements[0]!.cashDate) : null,
        version: entry.version,
      };
    });
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > query.limit && last ? encodeCursor(last.dueOn, last.id) : null,
    };
  }

  async update(
    userId: string,
    id: string,
    changes: EntryChanges,
    settledOn?: string,
  ): Promise<EntryView> {
    const spaceId = await this.spaceOf(userId);
    if (settledOn && settledOn > todayInSaoPaulo()) throw EntryErrors.dateInFuture();
    return this.prisma.$transaction(async (tx) => {
      const current = settledOn
        ? await tx.entry.findFirst({ where: { ...calendarFilter(spaceId), id }, include })
        : await this.findLive(tx, spaceId, id, ["income", "expense"]);
      if (!current) throw EntryErrors.notFound();
      if (settledOn && current.paid) throw EntryErrors.versionConflict();
      const before = this.toView(spaceId, current);
      const kind = current.kind as "income" | "expense";
      // Compra no cartão: a data de caixa é o vencimento da fatura, que a edição daqui recalcularia errado.
      const onInvoice = await tx.movement.count({
        where: { entryId: id, invoiceId: { not: null } },
      });
      if (onInvoice > 0) throw EntryErrors.cardPurchaseNotEditable();

      if (changes.accountId !== undefined && changes.accountId !== before.accountId) {
        await this.checkAccount(tx, spaceId, changes.accountId, EntryErrors.cardNeedsInvoice);
      }
      const amount = changes.amount ?? before.amount;
      const lines = nextSplit(before, amount, changes);
      // Categoria que o lançamento já tinha continua valendo, mesmo oculta depois; só as novas são conferidas.
      const kept = new Set(before.categories.map((l) => l.categoryId));
      for (const line of lines) {
        if (!kept.has(line.categoryId))
          await this.checkCategory(tx, spaceId, line.categoryId, kind);
      }
      if (changes.tagIds !== undefined) await this.tags.checkIds(tx, spaceId, changes.tagIds);
      checkPurchase(kind, changes);
      const storeId = changes.storeName
        ? await this.storeId(tx, spaceId, changes.storeName)
        : changes.storeName;

      // Só grava se ninguém mudou o lançamento desde que a pessoa abriu a tela (RNF-DAD-09).
      const notes =
        changes.notes === undefined
          ? undefined
          : changes.notes === null
            ? null
            : this.encryptNotes(spaceId, changes.notes);
      const { count } = await tx.entry.updateMany({
        where: {
          id,
          spaceId,
          version: changes.version,
          deletedAt: null,
          ...(settledOn ? { paid: false } : {}),
        },
        data: {
          date: changes.date === undefined ? undefined : civilDateToDb(changes.date),
          description: changes.description,
          notesCiphertext: notes,
          paid: changes.paid,
          storeId,
          dueOn:
            changes.dueOn === undefined
              ? undefined
              : changes.dueOn === null
                ? null
                : civilDateToDb(changes.dueOn),
          version: { increment: 1 },
        },
      });
      if (count === 0) throw EntryErrors.versionConflict();

      const date = changes.date ?? before.date;
      const paid = changes.paid ?? before.paid;
      const dueOn = changes.dueOn === undefined ? before.dueOn : changes.dueOn;
      const previousCashDate = dateOf(current.movements[0]!.cashDate);
      const paidDate =
        settledOn ?? (before.paid && previousCashDate !== before.date ? previousCashDate : date);
      await tx.movement.updateMany({
        where: { entryId: id },
        data: {
          accountId: changes.accountId,
          amount: signedAmount(kind, amount),
          cashDate: civilDateToDb(cashDate(paidDate, paid, dueOn)),
        },
      });
      await tx.entryCategory.deleteMany({ where: { entryId: id } });
      await tx.entryCategory.createMany({
        data: lines.map((l) => ({
          entryId: id,
          categoryId: l.categoryId,
          amount: BigInt(l.amount),
        })),
      });
      if (changes.tagIds !== undefined) {
        await tx.entryTag.deleteMany({ where: { entryId: id } });
        await tx.entryTag.createMany({
          data: changes.tagIds.map((tagId) => ({ entryId: id, tagId })),
        });
      }
      if (changes.items !== undefined) {
        await tx.entryItem.deleteMany({ where: { entryId: id } });
        await tx.entryItem.createMany({
          data: itemRows(changes.items).map((item) => ({ ...item, entryId: id })),
        });
      }

      const row = await tx.entry.findFirstOrThrow({ where: { id, spaceId }, include });
      const after = this.toView(spaceId, row);
      const changed = diff(snapshot(before), snapshot(after));
      if (changes.notes !== undefined && changes.notes !== before.notes) changed.notes = "changed";
      // Com uma categoria só, `categoryId` e `amount` já contam a mudança; a lista entra quando há divisão.
      const split = before.categories.length > 1 || after.categories.length > 1;
      if (split && splitKey(before.categories) !== splitKey(after.categories))
        changed.categories = [before.categories, after.categories];
      if (before.tagIds.join() !== after.tagIds.join())
        changed.tagIds = [before.tagIds, after.tagIds];
      if (before.store?.id !== after.store?.id)
        changed.store = [before.store?.name ?? null, after.store?.name ?? null];
      if (JSON.stringify(before.items) !== JSON.stringify(after.items))
        changed.items = [before.items, after.items];
      if (settledOn) changed.paidOn = [null, settledOn];
      await this.audit(tx, spaceId, userId, id, "update", changed);
      return after;
    });
  }

  /** Manda para a lixeira (RNF-DAD-10): sai do saldo e das listas, mas dá para restaurar. */
  async trash(userId: string, id: string): Promise<void> {
    const spaceId = await this.spaceOf(userId);
    await this.prisma.$transaction(async (tx) => {
      await this.findLive(tx, spaceId, id, TRASHABLE);
      await this.checkInvoiceMutation(tx, id);
      await tx.entry.update({
        where: { id },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
      await this.audit(tx, spaceId, userId, id, "delete", {});
    });
  }

  /** Tira da lixeira, dentro de uma transação já aberta (a rota passa pela chave de idempotência). */
  async restoreInTx(tx: Tx, spaceId: string, userId: string, id: string): Promise<EntryView> {
    const current = await tx.entry.findFirst({
      where: { id, spaceId, deletedAt: { not: null }, kind: { in: TRASHABLE } },
      select: { id: true },
    });
    if (!current) throw EntryErrors.notFound();
    await this.checkInvoiceMutation(tx, id);
    await tx.entry.update({ where: { id }, data: { deletedAt: null, version: { increment: 1 } } });
    await this.audit(tx, spaceId, userId, id, "restore", {});
    const row = await tx.entry.findFirstOrThrow({ where: { id, spaceId }, include });
    return this.toView(spaceId, row);
  }

  /**
   * Transferência entre contas próprias (RF-CTA-03): um lançamento com dois movimentos que somam zero
   * (RNF-DAD-01), sai de uma conta e entra na outra no mesmo dia. Não tem categoria, então não conta como
   * gasto nem como entrada. Pagar a fatura do cartão é outra coisa, da área do cartão (M2-11).
   */
  async createTransferInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    input: NewTransfer,
    invoiceId?: string,
  ): Promise<EntryView> {
    if (invoiceId) {
      await this.checkAccount(tx, spaceId, input.fromAccountId, EntryErrors.transferNeedsCardArea);
    } else {
      await this.checkTransferAccounts(tx, spaceId, input.fromAccountId, input.toAccountId);
    }
    const day = civilDateToDb(input.date);
    const movements = transferMovements(input.fromAccountId, input.toAccountId, input.amount, day);
    const row = await tx.entry.create({
      data: {
        spaceId,
        kind: "transfer",
        date: day,
        description: input.description ?? null,
        notesCiphertext: input.notes ? this.encryptNotes(spaceId, input.notes) : null,
        paid: true,
        createdByUserId: userId,
        movements: {
          create: movements.map((movement) => ({
            ...movement,
            ...(invoiceId && movement.accountId === input.toAccountId ? { invoiceId } : {}),
          })),
        },
      },
      include,
    });
    const view = this.toView(spaceId, row);
    await this.audit(tx, spaceId, userId, row.id, "create", diff(null, transferSnapshot(view)));
    return view;
  }

  async updateTransfer(userId: string, id: string, changes: TransferChanges): Promise<EntryView> {
    const spaceId = await this.spaceOf(userId);
    return this.prisma.$transaction(async (tx) => {
      const before = this.toView(spaceId, await this.findLive(tx, spaceId, id, ["transfer"]));
      await this.checkInvoiceMutation(tx, id);
      const from = changes.fromAccountId ?? before.accountId;
      const to = changes.toAccountId ?? before.toAccountId!;
      if (from !== before.accountId || to !== before.toAccountId) {
        await this.checkTransferAccounts(tx, spaceId, from, to);
      }

      const notes =
        changes.notes === undefined
          ? undefined
          : changes.notes === null
            ? null
            : this.encryptNotes(spaceId, changes.notes);
      const { count } = await tx.entry.updateMany({
        where: { id, spaceId, version: changes.version, deletedAt: null },
        data: {
          date: changes.date === undefined ? undefined : civilDateToDb(changes.date),
          description: changes.description,
          notesCiphertext: notes,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw EntryErrors.versionConflict();

      const day = civilDateToDb(changes.date ?? before.date);
      await tx.movement.deleteMany({ where: { entryId: id } });
      await tx.movement.createMany({
        data: transferMovements(from, to, changes.amount ?? before.amount, day).map((m) => ({
          ...m,
          entryId: id,
        })),
      });

      const after = this.toView(
        spaceId,
        await tx.entry.findFirstOrThrow({ where: { id, spaceId }, include }),
      );
      const changed = diff(transferSnapshot(before), transferSnapshot(after));
      if (changes.notes !== undefined && changes.notes !== before.notes) changed.notes = "changed";
      await this.audit(tx, spaceId, userId, id, "update", changed);
      return after;
    });
  }

  /**
   * Ajuste de saldo (RF-CTA-04): a pessoa informa o saldo do banco e o app grava a diferença como um
   * lançamento de ajuste, que aparece no extrato e no histórico com o saldo de antes e o de depois.
   * Trava a conta durante o cálculo, para dois ajustes ao mesmo tempo não somarem a diferença duas vezes.
   */
  async createAdjustmentInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    accountId: string,
    input: NewAdjustment,
  ): Promise<EntryView> {
    const today = todayInSaoPaulo();
    const date = input.date ?? today;
    if (date > today) throw EntryErrors.dateInFuture();

    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${accountId}::uuid AND space_id = ${spaceId}::uuid FOR UPDATE`;
    await this.checkAccount(tx, spaceId, accountId, EntryErrors.adjustmentOnCard);
    const adjustmentDate = civilDateToDb(date);
    const sum = await tx.movement.aggregate({
      where: {
        accountId,
        cashDate: { lte: adjustmentDate },
        entry: { spaceId, paid: true, deletedAt: null },
      },
      _sum: { amount: true },
    });
    const current = sum._sum.amount ?? 0n;
    const target = BigInt(input.balance);
    const difference = target - current;
    if (difference === 0n) throw EntryErrors.nothingToAdjust();

    const row = await tx.entry.create({
      data: {
        spaceId,
        kind: "adjustment",
        date: adjustmentDate,
        notesCiphertext: input.notes ? this.encryptNotes(spaceId, input.notes) : null,
        paid: true,
        createdByUserId: userId,
        movements: { create: { accountId, amount: difference, cashDate: adjustmentDate } },
      },
      include,
    });
    const view = this.toView(spaceId, row);
    await this.audit(tx, spaceId, userId, row.id, "create", {
      accountId: [null, accountId],
      date: [null, date],
      amount: [null, toCents(difference)],
      balance: [toCents(current), toCents(target)],
    });
    return view;
  }

  /**
   * Estorno ou crédito na fatura do cartão (M2-11, RF-CAR-06): um lançamento `adjustment` com um movimento
   * positivo no cartão, ligado à fatura, que abate o que está em aberto. É a exceção à regra do M2-06 de que
   * o ajuste não vale para cartão. Quem chama (a área do cartão) trava o cartão e confere o valor e a data.
   */
  async createInvoiceCreditInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    input: NewInvoiceCredit,
  ): Promise<EntryView> {
    await this.checkAccount(tx, spaceId, input.cardId, "allowed");
    const day = civilDateToDb(input.date);
    const row = await tx.entry.create({
      data: {
        spaceId,
        kind: "adjustment",
        date: day,
        description: input.description,
        paid: true,
        createdByUserId: userId,
        movements: {
          create: {
            accountId: input.cardId,
            amount: BigInt(input.amount),
            cashDate: day,
            invoiceId: input.invoiceId,
          },
        },
      },
      include,
    });
    const view = this.toView(spaceId, row);
    await this.audit(tx, spaceId, userId, row.id, "create", {
      accountId: [null, input.cardId],
      date: [null, input.date],
      amount: [null, input.amount],
      description: [null, input.description],
    });
    return view;
  }

  /** Lançamento fora da lixeira, de um dos tipos que a rota aceita. */
  private async findLive(
    tx: Tx,
    spaceId: string,
    id: string,
    kinds: EntryKind[],
  ): Promise<EntryRow> {
    const row = await tx.entry.findFirst({ where: { id, spaceId, deletedAt: null }, include });
    if (!row) throw EntryErrors.notFound();
    if (!kinds.includes(row.kind)) throw EntryErrors.notEditable();
    return row;
  }

  private async checkInvoiceMutation(tx: Tx, entryId: string) {
    const movement = await tx.movement.findFirst({
      where: { entryId, invoiceId: { not: null } },
      select: { invoiceId: true, accountId: true, amount: true },
    });
    if (!movement) return;
    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${movement.accountId}::uuid FOR UPDATE`;
    const settlements = await tx.movement.count({
      where: { invoiceId: movement.invoiceId, amount: { gt: 0n }, entry: { deletedAt: null } },
    });
    if (movement.amount > 0n || settlements > 0) throw EntryErrors.invoiceMutation();
  }

  private async checkTransferAccounts(tx: Tx, spaceId: string, from: string, to: string) {
    if (from === to) throw EntryErrors.sameAccount();
    await this.checkAccount(tx, spaceId, from, EntryErrors.transferNeedsCardArea);
    await this.checkAccount(tx, spaceId, to, EntryErrors.transferNeedsCardArea);
  }

  /** `card`: "allowed" deixa passar o cartão; senão, o erro para quando a conta é cartão. */
  private async checkAccount(
    db: Db,
    spaceId: string,
    accountId: string,
    card: "allowed" | (() => ApiError),
  ) {
    const account = await db.account.findFirst({
      where: { id: accountId, spaceId },
      select: { kind: true, archivedAt: true },
    });
    // Conta de outra pessoa conta como "não existe": nunca dizemos que o id é de alguém.
    if (!account) throw EntryErrors.accountNotFound();
    if (account.archivedAt) throw EntryErrors.accountArchived();
    if (account.kind === "credit_card" && card !== "allowed") throw card();
  }

  private async checkCategory(
    db: Db,
    spaceId: string,
    categoryId: string,
    kind: "income" | "expense",
  ) {
    const category = await db.category.findFirst({
      where: { id: categoryId, spaceId },
      select: { kind: true, hiddenAt: true },
    });
    if (!category) throw EntryErrors.categoryNotFound();
    if (category.kind !== kind) throw EntryErrors.categoryKindMismatch();
    if (category.hiddenAt) throw EntryErrors.categoryHidden();
  }

  /**
   * A loja com este nome no espaço da pessoa, ou uma nova (#441). Maiúscula, acento e espaço a mais não
   * criam outra: vale o nome que já estava. Duas compras ao mesmo tempo na mesma loja nova não colidem.
   */
  private async storeId(tx: Tx, spaceId: string, name: string): Promise<string> {
    const nameKey = storeKey(name);
    const where = { spaceId_nameKey: { spaceId, nameKey } };
    const existing = await tx.store.findUnique({ where, select: { id: true } });
    if (existing) return existing.id;
    if ((await tx.store.count({ where: { spaceId } })) >= MAX_STORES_PER_SPACE)
      throw EntryErrors.tooManyStores();
    await tx.store.createMany({ data: { spaceId, name, nameKey }, skipDuplicates: true });
    return (await tx.store.findUniqueOrThrow({ where, select: { id: true } })).id;
  }

  private audit(
    tx: Tx,
    spaceId: string,
    actorUserId: string | null,
    entityId: string,
    action: "create" | "update" | "delete" | "restore",
    changes: Record<string, unknown>,
  ) {
    return tx.auditLog.create({
      data: {
        spaceId,
        actorUserId,
        entityType: "entry",
        entityId,
        action,
        changes: changes as object,
      },
    });
  }

  private encryptNotes(spaceId: string, notes: string) {
    return this.cipher.encrypt(notes, notesContext(spaceId));
  }

  private toView(spaceId: string, row: EntryRow): EntryView {
    // Na transferência, a origem é o movimento que sai (negativo) e o destino, o que entra.
    const isTransfer = row.kind === "transfer";
    const first = isTransfer ? row.movements.find((m) => m.amount < 0n)! : row.movements[0]!;
    const destination = isTransfer ? row.movements.find((m) => m.amount > 0n)! : null;
    return {
      id: row.id,
      kind: row.kind,
      date: dateOf(row.date),
      amount: Math.abs(toCents(first.amount)),
      accountId: first.accountId,
      toAccountId: destination?.accountId ?? null,
      recurrenceId: row.recurrenceId,
      installmentNumber: row.installmentNumber,
      installmentCount: row.installmentPurchase?.installmentCount ?? null,
      movements: row.movements.map((m) => ({ accountId: m.accountId, amount: toCents(m.amount) })),
      categoryId: row.categories[0]?.categoryId ?? null,
      categories: row.categories.map((l) => ({
        categoryId: l.categoryId,
        amount: toCents(l.amount),
      })),
      tagIds: row.tags.map((t) => t.tagId),
      store: row.store,
      items: row.items.map((item) => ({ ...item, unitPrice: toCents(item.unitPrice) })),
      description: row.description,
      notes: row.notesCiphertext
        ? this.cipher.decrypt(row.notesCiphertext, notesContext(spaceId))
        : null,
      paid: row.paid,
      dueOn: row.dueOn ? dateOf(row.dueOn) : null,
      deleted: row.deletedAt !== null,
      version: row.version,
    };
  }
}

/** Loja e itens são da compra: numa entrada, não fazem sentido. Tirar (`null` ou `[]`) sempre pode. */
function checkPurchase(
  kind: "income" | "expense",
  purchase: { storeName?: string | null; items?: EntryItemView[] },
) {
  if (kind !== "expense" && (purchase.storeName || purchase.items?.length))
    throw EntryErrors.purchaseOnlyExpense();
}

const itemRows = (items: EntryItemView[]) =>
  items.map((item, index) => ({
    position: index + 1,
    name: item.name,
    quantityMilli: item.quantityMilli,
    unitPrice: BigInt(item.unitPrice),
  }));

/** Linhas de categoria de um lançamento novo: a divisão, a categoria única ou nenhuma. */
function splitOf(amount: number, categoryId?: string, categories?: CategoryLine[]): CategoryLine[] {
  if (categories) {
    if (categories.reduce((sum, l) => sum + l.amount, 0) !== amount)
      throw EntryErrors.splitMismatch();
    return categories;
  }
  return categoryId ? [{ categoryId, amount }] : [];
}

/**
 * Linhas depois da edição. `categories` troca a divisão; `categoryId` vira uma linha só (ou nenhuma, com
 * `null`). Sem nenhum dos dois, a categoria única acompanha o valor novo; a divisão não, porque o app não
 * sabe de qual parte tirar ou pôr: aí mudar o valor pede a divisão nova junto.
 */
function nextSplit(
  before: EntryView,
  amount: number,
  changes: { categoryId?: string | null; categories?: CategoryLine[] },
): CategoryLine[] {
  if (changes.categories !== undefined || changes.categoryId !== undefined) {
    return splitOf(amount, changes.categoryId ?? undefined, changes.categories);
  }
  if (before.categories.length > 1) {
    if (amount !== before.amount) throw EntryErrors.splitNeedsLines();
    return before.categories;
  }
  return before.categoryId ? [{ categoryId: before.categoryId, amount }] : [];
}

const splitKey = (lines: CategoryLine[]) => lines.map((l) => `${l.categoryId}:${l.amount}`).join();

function calendarFilter(spaceId: string): Prisma.EntryWhereInput {
  return {
    spaceId,
    kind: { in: ["income", "expense"] },
    deletedAt: null,
    dueOn: { not: null },
    movements: { some: { invoiceId: null, account: { spaceId, kind: { not: "credit_card" } } } },
  };
}

/** Aspas de LIKE: `%` e `_` digitados pela pessoa valem como texto, não como curinga. */
const likeText = (text: string) => text.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * Busca da lista (RF-BUS-01). Vai num `AND` porque o filtro de conta e o cursor já usam as chaves
 * `movements` e `OR`. O texto procura na descrição e no nome da categoria (ou da categoria mãe), sem
 * diferença de maiúscula. O valor compara com o movimento sem sinal: gasto, entrada e transferência.
 */
function searchWhere(filter: ListFilter): Prisma.EntryWhereInput {
  const parts: Prisma.EntryWhereInput[] = [];
  if (filter.q) {
    const text = { contains: likeText(filter.q), mode: "insensitive" } as const;
    parts.push({
      OR: [
        { description: text },
        {
          categories: {
            some: { category: { OR: [{ name: text }, { parent: { name: text } }] } },
          },
        },
      ],
    });
  }
  if (filter.amountMin !== undefined || filter.amountMax !== undefined) {
    const min = BigInt(filter.amountMin ?? 1);
    const max = BigInt(filter.amountMax ?? 999_999_999_999);
    parts.push({
      movements: {
        some: { OR: [{ amount: { gte: min, lte: max } }, { amount: { gte: -max, lte: -min } }] },
      },
    });
  }
  return parts.length > 0 ? { AND: parts } : {};
}

function signedAmount(kind: "income" | "expense", amount: number): bigint {
  return kind === "expense" ? -BigInt(amount) : BigInt(amount);
}

/**
 * Data de caixa do movimento (RNF-DAD-06): pago, é a data do lançamento; a pagar, é o vencimento (ou a data,
 * se não tiver vencimento). O cartão troca isso pelo vencimento da fatura no M2-09.
 */
function cashDate(date: string, paid: boolean, dueOn: string | null): string {
  return paid ? date : (dueOn ?? date);
}

function transferMovements(from: string, to: string, amount: number, day: Date) {
  return [
    { accountId: from, amount: -BigInt(amount), cashDate: day },
    { accountId: to, amount: BigInt(amount), cashDate: day },
  ];
}

function transferSnapshot(view: EntryView): TransferSnapshot {
  return {
    amount: view.amount,
    date: view.date,
    fromAccountId: view.accountId,
    toAccountId: view.toAccountId,
    description: view.description,
  };
}

function snapshot(view: EntryView): Snapshot {
  return {
    amount: view.amount,
    date: view.date,
    accountId: view.accountId,
    categoryId: view.categoryId,
    description: view.description,
    paid: view.paid,
    dueOn: view.dueOn,
  };
}

/** `{ campo: [antes, depois] }` só com o que mudou. */
function diff<T extends Record<string, unknown>>(
  before: T | null,
  after: T,
): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof T & string)[]) {
    const old = before ? before[key] : null;
    if (old !== after[key]) changes[key] = [old, after[key]];
  }
  return changes;
}

const dateOf = (date: Date) => date.toISOString().slice(0, 10);

function toCents(value: bigint): number {
  const cents = Number(value);
  if (!Number.isSafeInteger(cents)) throw new RangeError("Valor grande demais para centavos.");
  return cents;
}

function encodeCursor(date: string, id: string): string {
  return Buffer.from(`${date}|${id}`, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { date: string; id: string } {
  const [date, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (!date || !id || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^[0-9a-f-]{36}$/.test(id)) {
    throw EntryErrors.invalidCursor();
  }
  return { date, id };
}
