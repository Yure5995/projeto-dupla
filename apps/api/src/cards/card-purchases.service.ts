import { Injectable } from "@nestjs/common";

import { addMonthsCivil, civilDateToDb, dbToCivilDate } from "../common/civil-date";
import type { Tx } from "../entries/entries.service";
import { EntriesService } from "../entries/entries.service";
import { installmentPlan } from "./card-billing";
import type { CardInvoice } from "./card-billing";
import { CardErrors } from "./cards.errors";
import type { PurchaseView } from "./cards.schemas";

export interface NewPurchase {
  amount: number;
  date: string;
  installments?: number;
  categoryId?: string;
  description?: string;
  notes?: string;
}

/**
 * Compra no cartão (M2-09, RF-CAR-02 e 03). A fatura de cada parcela sai das contas do cartão
 * (`card-billing.ts`, cópia do motor) e é criada na primeira compra que cai nela, com o fechamento e o
 * vencimento congelados (RNF-DAD-02). Cada parcela é um gasto pago criado pelo `EntriesService.createInTx`,
 * com o movimento na fatura e o vencimento dela como data de caixa (RNF-DAD-06).
 *
 * A data de competência de cada parcela é a da compra somada de um mês por parcela: R$ 1.200 em 12x pesa
 * R$ 100 em cada mês do orçamento, e não R$ 1.200 no mês da compra.
 */
@Injectable()
export class CardPurchasesService {
  constructor(private readonly entries: EntriesService) {}

  async createInTx(
    tx: Tx,
    spaceId: string,
    userId: string,
    cardId: string,
    input: NewPurchase,
  ): Promise<PurchaseView> {
    // Trava o cartão: duas compras ao mesmo tempo não criam a mesma fatura duas vezes.
    await tx.$queryRaw`SELECT id FROM accounts WHERE id = ${cardId}::uuid AND space_id = ${spaceId}::uuid AND kind = 'credit_card' FOR UPDATE`;
    const card = await tx.account.findFirst({
      where: { id: cardId, spaceId, kind: "credit_card" },
      select: { archivedAt: true, card: { select: { closingDay: true, dueDay: true } } },
    });
    // Cartão de outra pessoa conta como "não existe".
    if (!card?.card) throw CardErrors.notFound();
    if (card.archivedAt) throw CardErrors.archived();

    const count = input.installments ?? 1;
    const plan = installmentPlan(card.card, input.date, input.amount, count);
    const purchase =
      count > 1
        ? await tx.installmentPurchase.create({
            data: {
              spaceId,
              cardAccountId: cardId,
              purchaseDate: civilDateToDb(input.date),
              totalAmount: BigInt(input.amount),
              installmentCount: count,
              description: input.description ?? null,
            },
            select: { id: true },
          })
        : null;

    const installments: PurchaseView["installments"] = [];
    for (const item of plan) {
      const invoice = await this.invoiceFor(tx, cardId, item.invoice);
      const entry = await this.entries.createInTx(
        tx,
        spaceId,
        userId,
        {
          kind: "expense",
          amount: item.amount,
          date: addMonthsCivil(input.date, item.number - 1),
          accountId: cardId,
          categoryId: input.categoryId,
          description: input.description,
          notes: input.notes,
          paid: true,
        },
        {
          invoiceId: invoice.id,
          cashDate: invoice.dueOn,
          installment: purchase ? { purchaseId: purchase.id, number: item.number } : undefined,
        },
      );
      installments.push({
        number: item.number,
        amount: item.amount,
        invoiceMonth: item.invoice.month,
        dueOn: invoice.dueOn,
        entry,
      });
    }
    return { installmentPurchaseId: purchase?.id ?? null, installments };
  }

  /**
   * A fatura do mês, criada se ainda não existe. A que já existe guarda as datas de quando nasceu, mesmo
   * que os dias do cartão tenham mudado depois.
   */
  private async invoiceFor(
    tx: Tx,
    cardId: string,
    planned: CardInvoice,
  ): Promise<{ id: string; dueOn: string }> {
    const existing = await tx.invoice.findUnique({
      where: {
        cardAccountId_referenceMonth: { cardAccountId: cardId, referenceMonth: planned.month },
      },
      select: { id: true, dueOn: true, status: true },
    });
    if (existing?.status === "paid") throw CardErrors.invoiceSettled();
    if (existing) return { id: existing.id, dueOn: dbToCivilDate(existing.dueOn) };
    const created = await tx.invoice.create({
      data: {
        cardAccountId: cardId,
        referenceMonth: planned.month,
        opensOn: civilDateToDb(planned.opensOn),
        closesOn: civilDateToDb(planned.closesOn),
        dueOn: civilDateToDb(planned.dueOn),
      },
      select: { id: true },
    });
    return { id: created.id, dueOn: planned.dueOn };
  }
}
