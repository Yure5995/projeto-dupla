import { Injectable } from "@nestjs/common";

import { civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import type { Prisma } from "../generated/prisma/client";
import { EntriesService } from "../entries/entries.service";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";
import { invoiceForMonth, invoiceForPurchase } from "./card-billing";
import { CardErrors } from "./cards.errors";
import type { InvoicesView, InvoiceSettlement } from "./cards.schemas";

type InvoiceDates = { month: string; opensOn: string; closesOn: string; dueOn: string };

/**
 * Faturas do cartão (M2-10, RF-CAR-04): as fechadas que ainda não foram pagas, a atual (a que recebe uma
 * compra feita hoje) e as próximas, com o que já caiu em cada uma (parcelas futuras incluídas).
 *
 * Limite disponível = limite − o que está em aberto (RNF-DAD-02). O que está em aberto é o saldo devedor do
 * cartão: todas as compras pagas e fora da lixeira, menos o que já entrou de pagamento ou estorno (M2-11).
 * Assim uma compra em 10x ocupa o limite inteiro e libera a cada fatura paga, como nos bancos.
 */
@Injectable()
export class CardInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
    private readonly entries: EntriesService,
  ) {}

  async settleInTx(
    tx: Prisma.TransactionClient,
    spaceId: string,
    userId: string,
    cardId: string,
    month: string,
    input: InvoiceSettlement,
  ) {
    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${cardId}::uuid AND space_id = ${spaceId}::uuid AND kind = 'credit_card' FOR UPDATE`;
    const invoice = await tx.invoice.findFirst({
      where: { referenceMonth: month, cardAccountId: cardId, card: { spaceId } },
      select: { id: true, status: true },
    });
    if (!invoice) throw CardErrors.notFound();
    if (invoice.status === "paid") throw CardErrors.invoiceSettled();
    const balance = await tx.movement.aggregate({
      where: { invoiceId: invoice.id, entry: { spaceId, paid: true, deletedAt: null } },
      _sum: { amount: true },
    });
    const outstanding = -(balance._sum.amount ?? 0n);
    const amount = BigInt(input.amount);
    if (amount > outstanding || input.date > todayInSaoPaulo())
      throw CardErrors.invalidSettlement();

    let entryId: string;
    if (input.kind === "payment") {
      const entry = await this.entries.createTransferInTx(
        tx,
        spaceId,
        userId,
        {
          fromAccountId: input.fromAccountId,
          toAccountId: cardId,
          amount: input.amount,
          date: input.date,
          description: "Pagamento da fatura",
        },
        invoice.id,
      );
      entryId = entry.id;
    } else {
      const date = civilDateToDb(input.date);
      const entry = await tx.entry.create({
        data: {
          spaceId,
          kind: "adjustment",
          date,
          description: input.description,
          paid: true,
          createdByUserId: userId,
          movements: {
            create: { accountId: cardId, cashDate: date, amount, invoiceId: invoice.id },
          },
        },
        select: { id: true },
      });
      entryId = entry.id;
      await tx.auditLog.create({
        data: {
          spaceId,
          actorUserId: userId,
          entityType: "entry",
          entityId: entryId,
          action: "create",
          changes: { kind: [null, "adjustment"], amount: [null, input.amount] },
        },
      });
    }
    const remaining = outstanding - amount;
    if (remaining === 0n) {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "paid", version: { increment: 1 } },
      });
    }
    return { entryId, remaining: toCents(remaining) };
  }

  async list(userId: string, cardId: string, count: number): Promise<InvoicesView> {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const card = await this.prisma.account.findFirst({
      where: { id: cardId, spaceId, kind: "credit_card" },
      select: { card: { select: { creditLimit: true, closingDay: true, dueDay: true } } },
    });
    // Cartão de outra pessoa conta como "não existe".
    if (!card?.card) throw CardErrors.notFound();
    const billing = { closingDay: card.card.closingDay, dueDay: card.card.dueDay };
    const today = todayInSaoPaulo();

    // As que vêm por cálculo: a atual e as próximas, pelos dias de hoje do cartão.
    const current = invoiceForPurchase(billing, today);
    const months = Array.from({ length: count }, (_, i) => addMonths(current.month, i));

    const stored = await this.prisma.invoice.findMany({
      where: {
        cardAccountId: cardId,
        OR: [
          { referenceMonth: { in: months } },
          // Fechadas antes da atual e ainda não pagas: é a fatura "a pagar".
          { referenceMonth: { lt: current.month }, status: { not: "paid" } },
        ],
      },
      orderBy: { referenceMonth: "asc" },
      select: {
        id: true,
        referenceMonth: true,
        opensOn: true,
        closesOn: true,
        dueOn: true,
        status: true,
      },
    });
    const byMonth = new Map(stored.map((row) => [row.referenceMonth, row]));

    const movements = await this.prisma.movement.findMany({
      where: {
        invoiceId: { in: stored.map((row) => row.id) },
        entry: { spaceId, deletedAt: null, paid: true },
      },
      orderBy: [{ entry: { date: "asc" } }, { id: "asc" }],
      select: {
        invoiceId: true,
        amount: true,
        entry: {
          select: {
            id: true,
            date: true,
            description: true,
            installmentNumber: true,
            installmentPurchase: { select: { installmentCount: true } },
          },
        },
      },
    });

    // Fechadas sem pagar só entram se têm algo; as do período atual em diante, sempre.
    const past = stored.filter((row) => row.referenceMonth < current.month);
    const withItems = new Set(movements.map((m) => m.invoiceId));
    const allMonths = [
      ...past.filter((row) => withItems.has(row.id)).map((row) => row.referenceMonth),
      ...months,
    ];

    const invoices = allMonths.map((month) => {
      const row = byMonth.get(month);
      const dates: InvoiceDates = row
        ? {
            month,
            opensOn: dbToCivilDate(row.opensOn),
            closesOn: dbToCivilDate(row.closesOn),
            dueOn: dbToCivilDate(row.dueOn),
          }
        : invoiceForMonth(billing, month);
      const items = row
        ? movements
            .filter((m) => m.invoiceId === row.id)
            .map((m) => ({
              entryId: m.entry.id,
              date: dbToCivilDate(m.entry.date),
              description: m.entry.description,
              // Gasto aparece positivo na fatura; estorno e crédito, negativo.
              amount: -toCents(m.amount),
              installmentNumber: m.entry.installmentNumber,
              installmentCount: m.entry.installmentPurchase?.installmentCount ?? null,
            }))
        : [];
      return {
        ...dates,
        status: statusOf(row?.status ?? "open", dates, today),
        total: items.reduce((sum, item) => sum + item.amount, 0),
        items,
      };
    });

    const balance = await this.prisma.movement.aggregate({
      where: { accountId: cardId, entry: { spaceId, paid: true, deletedAt: null } },
      _sum: { amount: true },
    });
    const creditLimit = toCents(card.card.creditLimit);
    // Crédito a mais (saldo positivo) não aumenta o limite.
    const used = Math.max(0, -toCents(balance._sum.amount ?? 0n));
    return { cardId, creditLimit, used, available: creditLimit - used, invoices };
  }
}

/**
 * Situação para a pessoa: paga quando foi marcada como paga (M2-11); senão, fechada a partir do dia do
 * fechamento, vencida depois do vencimento, e aberta antes disso.
 */
function statusOf(
  stored: "open" | "closed" | "paid",
  dates: InvoiceDates,
  today: string,
): "open" | "closed" | "overdue" | "paid" {
  if (stored === "paid") return "paid";
  if (today > dates.dueOn) return "overdue";
  if (today >= dates.closesOn) return "closed";
  return "open";
}

function addMonths(month: string, months: number): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + (m - 1) + months;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String((index % 12) + 1).padStart(2, "0")}`;
}

function toCents(value: bigint): number {
  const cents = Number(value);
  if (!Number.isSafeInteger(cents)) throw new RangeError("Valor grande demais para centavos.");
  return cents;
}
