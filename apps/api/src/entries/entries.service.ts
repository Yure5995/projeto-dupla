import { Injectable } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { civilDateToDb } from "../common/civil-date";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";
import { EntryErrors } from "./entries.errors";
import type { EntryKind, EntryView } from "./entries.schemas";

export type Tx = Parameters<Parameters<PrismaService["$transaction"]>[0]>[0];
type Db = Tx | PrismaService;

export interface NewEntry {
  kind: "income" | "expense";
  amount: number;
  date: string;
  accountId: string;
  categoryId?: string;
  description?: string;
  notes?: string;
  paid?: boolean;
  dueOn?: string;
}

export interface EntryChanges {
  version: number;
  amount?: number;
  date?: string;
  accountId?: string;
  categoryId?: string | null;
  description?: string | null;
  notes?: string | null;
  paid?: boolean;
  dueOn?: string | null;
}

export interface ListFilter {
  from?: string;
  to?: string;
  accountId?: string;
  trash: boolean;
  limit: number;
  cursor?: string;
}

const include = {
  movements: { select: { accountId: true, amount: true }, orderBy: { id: "asc" } },
  categories: { select: { categoryId: true }, orderBy: { id: "asc" }, take: 1 },
} as const;

type EntryRow = {
  id: string;
  kind: EntryKind;
  date: Date;
  description: string | null;
  notesCiphertext: Uint8Array | null;
  paid: boolean;
  dueOn: Date | null;
  deletedAt: Date | null;
  version: number;
  movements: { accountId: string; amount: bigint }[];
  categories: { categoryId: string }[];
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
  ) {}

  spaceOf(userId: string): Promise<string> {
    return this.spaces.personalSpaceId(userId);
  }

  /**
   * Cria dentro de uma transação já aberta. Sem `invoiceId`, recusa cartão: compra no cartão precisa da
   * fatura certa, que é a área do cartão (M2-09) que escolhe.
   */
  async createInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    input: NewEntry,
    options: { invoiceId?: string } = {},
  ): Promise<EntryView> {
    await this.checkAccount(tx, spaceId, input.accountId, options.invoiceId !== undefined);
    if (input.categoryId) await this.checkCategory(tx, spaceId, input.categoryId, input.kind);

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
        createdByUserId: userId,
        movements: {
          create: {
            accountId: input.accountId,
            amount: signed,
            cashDate: civilDateToDb(cashDate(input.date, paid, input.dueOn ?? null)),
            invoiceId: options.invoiceId ?? null,
          },
        },
        categories: input.categoryId
          ? { create: { categoryId: input.categoryId, amount: BigInt(input.amount) } }
          : undefined,
      },
      include,
    });
    const view = this.toView(spaceId, row);
    await this.audit(tx, spaceId, userId, row.id, "create", diff(null, snapshot(view)));
    return view;
  }

  /**
   * Evento de uso do lançamento feito à mão (seção 8: "tempo até o 1º lançamento" e "lança em 3 semanas").
   * Conta o quê, nunca quem: no primeiro, vai só quantos dias depois do cadastro.
   */
  async trackCreated(userId: string, spaceId: string, entry: EntryView): Promise<void> {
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
      source: "manual",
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
        ...(after
          ? {
              OR: [
                { date: { lt: civilDateToDb(after.date) } },
                { date: civilDateToDb(after.date), id: { lt: after.id } },
              ],
            }
          : {}),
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

  async update(userId: string, id: string, changes: EntryChanges): Promise<EntryView> {
    const spaceId = await this.spaceOf(userId);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.findEditable(tx, spaceId, id);
      const before = this.toView(spaceId, current);
      const kind = current.kind as "income" | "expense";

      if (changes.accountId !== undefined && changes.accountId !== before.accountId) {
        await this.checkAccount(tx, spaceId, changes.accountId, false);
      }
      if (changes.categoryId && changes.categoryId !== before.categoryId) {
        await this.checkCategory(tx, spaceId, changes.categoryId, kind);
      }

      // Só grava se ninguém mudou o lançamento desde que a pessoa abriu a tela (RNF-DAD-09).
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
          paid: changes.paid,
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

      const amount = changes.amount ?? before.amount;
      const date = changes.date ?? before.date;
      const paid = changes.paid ?? before.paid;
      const dueOn = changes.dueOn === undefined ? before.dueOn : changes.dueOn;
      await tx.movement.updateMany({
        where: { entryId: id },
        data: {
          accountId: changes.accountId,
          amount: signedAmount(kind, amount),
          cashDate: civilDateToDb(cashDate(date, paid, dueOn)),
        },
      });
      const categoryId = changes.categoryId === undefined ? before.categoryId : changes.categoryId;
      await tx.entryCategory.deleteMany({ where: { entryId: id } });
      if (categoryId) {
        await tx.entryCategory.create({
          data: { entryId: id, categoryId, amount: BigInt(amount) },
        });
      }

      const row = await tx.entry.findFirstOrThrow({ where: { id, spaceId }, include });
      const after = this.toView(spaceId, row);
      const changed = diff(snapshot(before), snapshot(after));
      if (changes.notes !== undefined && changes.notes !== before.notes) changed.notes = "changed";
      await this.audit(tx, spaceId, userId, id, "update", changed);
      return after;
    });
  }

  /** Manda para a lixeira (RNF-DAD-10): sai do saldo e das listas, mas dá para restaurar. */
  async trash(userId: string, id: string): Promise<void> {
    const spaceId = await this.spaceOf(userId);
    await this.prisma.$transaction(async (tx) => {
      await this.findEditable(tx, spaceId, id);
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
      where: { id, spaceId, deletedAt: { not: null }, kind: { in: ["income", "expense"] } },
      select: { id: true },
    });
    if (!current) throw EntryErrors.notFound();
    await tx.entry.update({ where: { id }, data: { deletedAt: null, version: { increment: 1 } } });
    await this.audit(tx, spaceId, userId, id, "restore", {});
    const row = await tx.entry.findFirstOrThrow({ where: { id, spaceId }, include });
    return this.toView(spaceId, row);
  }

  /** Só gasto e entrada fora da lixeira mudam por aqui; os outros tipos têm áreas próprias. */
  private async findEditable(tx: Tx, spaceId: string, id: string): Promise<EntryRow> {
    const row = await tx.entry.findFirst({ where: { id, spaceId, deletedAt: null }, include });
    if (!row) throw EntryErrors.notFound();
    if (row.kind !== "income" && row.kind !== "expense") throw EntryErrors.notEditable();
    return row;
  }

  private async checkAccount(db: Db, spaceId: string, accountId: string, cardAllowed: boolean) {
    const account = await db.account.findFirst({
      where: { id: accountId, spaceId },
      select: { kind: true, archivedAt: true },
    });
    // Conta de outra pessoa conta como "não existe": nunca dizemos que o id é de alguém.
    if (!account) throw EntryErrors.accountNotFound();
    if (account.archivedAt) throw EntryErrors.accountArchived();
    if (account.kind === "credit_card" && !cardAllowed) throw EntryErrors.cardNeedsInvoice();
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

  private audit(
    tx: Tx,
    spaceId: string,
    actorUserId: string,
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
    const first = row.movements[0]!;
    return {
      id: row.id,
      kind: row.kind,
      date: dateOf(row.date),
      amount: Math.abs(toCents(first.amount)),
      accountId: first.accountId,
      movements: row.movements.map((m) => ({ accountId: m.accountId, amount: toCents(m.amount) })),
      categoryId: row.categories[0]?.categoryId ?? null,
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

const notesContext = (spaceId: string) => `entries.notes:${spaceId}`;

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
function diff(before: Snapshot | null, after: Snapshot): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof Snapshot)[]) {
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
