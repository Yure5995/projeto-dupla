import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  installmentPlan,
  invoiceForMonth,
  invoiceForPurchase,
  splitInstallments,
} from "../src/cards/card-billing";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Compra no cartão (M2-09, RF-CAR-02 e 03). "Outro usuário não acessa" fica no ownership.test.ts.

interface Installment {
  number: number;
  amount: number;
  invoiceMonth: string;
  dueOn: string;
  entry: { id: string; kind: string; date: string; amount: number; paid: boolean; version: number };
}
interface Purchase {
  installmentPurchaseId: string | null;
  installments: Installment[];
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function newCard(user: TestUser, closingDay: number, dueDay: number) {
  const res = await user
    .post("/v1/cards")
    .send({ name: `Cartão ${closingDay}-${dueDay}`, creditLimit: 500_000, closingDay, dueDay });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string; version: number };
}

const buy = async (user: TestUser, cardId: string, body: Record<string, unknown>) => {
  const res = await user.post(`/v1/cards/${cardId}/purchases`).send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Purchase;
};

const movementsOf = (entryId: string) =>
  t.prisma.movement.findMany({ where: { entryId }, include: { invoice: true } });

describe("contas do cartão (cópia do motor, M1-01 e M1-02)", () => {
  const card = { closingDay: 10, dueDay: 20 };

  it("compra antes do fechamento entra na fatura do mês; no dia do fechamento, na seguinte", () => {
    expect(invoiceForPurchase(card, "2026-03-09")).toEqual({
      month: "2026-03",
      opensOn: "2026-02-10",
      closesOn: "2026-03-10",
      dueOn: "2026-03-20",
    });
    expect(invoiceForPurchase(card, "2026-03-10").month).toBe("2026-04");
  });

  it("dia que o mês não tem vira o último dia; vencimento antes do fechamento vai para o mês seguinte", () => {
    expect(invoiceForMonth({ closingDay: 31, dueDay: 8 }, "2026-02")).toEqual({
      month: "2026-02",
      opensOn: "2026-01-31",
      closesOn: "2026-02-28",
      dueOn: "2026-03-08",
    });
    // Fechamento 28 e vencimento 30: em fevereiro os dois cairiam no dia 28, então vence em março.
    expect(invoiceForMonth({ closingDay: 28, dueDay: 30 }, "2026-02").dueOn).toBe("2026-03-30");
    expect(invoiceForMonth({ closingDay: 28, dueDay: 30 }, "2026-01").dueOn).toBe("2026-01-30");
  });

  it("parcelas iguais em centavos, a sobra na 1ª, uma fatura por mês", () => {
    expect(splitInstallments(10_000, 3)).toEqual([3_334, 3_333, 3_333]);
    expect(() => splitInstallments(2, 3)).toThrow(RangeError);
    expect(() => splitInstallments(1_000, 100)).toThrow(RangeError);
    const plan = installmentPlan(card, "2026-11-15", 10_000, 3);
    expect(plan.map((p) => [p.number, p.amount, p.invoice.month])).toEqual([
      [1, 3_334, "2026-12"],
      [2, 3_333, "2027-01"],
      [3, 3_333, "2027-02"],
    ]);
  });
});

describe("compra no cartão vai para a fatura certa (RF-CAR-02)", () => {
  it("à vista: um gasto pago no cartão, na fatura do mês, com o vencimento como data de caixa", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const purchase = await buy(ana, card.id, {
      amount: 12_990,
      date: "2026-03-05",
      description: "Farmácia",
    });
    expect(purchase.installmentPurchaseId).toBeNull();
    expect(purchase.installments).toHaveLength(1);
    const [only] = purchase.installments as [Installment];
    expect(only).toMatchObject({
      number: 1,
      amount: 12_990,
      invoiceMonth: "2026-03",
      dueOn: "2026-03-20",
      entry: { kind: "expense", date: "2026-03-05", amount: 12_990, paid: true },
    });

    const [movement] = await movementsOf(only.entry.id);
    expect(movement).toMatchObject({ accountId: card.id, amount: -12_990n });
    expect(movement!.cashDate.toISOString().slice(0, 10)).toBe("2026-03-20");
    expect(movement!.invoice).toMatchObject({ cardAccountId: card.id, referenceMonth: "2026-03" });
    expect(movement!.invoice!.closesOn.toISOString().slice(0, 10)).toBe("2026-03-10");

    // Aparece na lista de lançamentos como qualquer gasto.
    const list = await ana.get(`/v1/entries?accountId=${card.id}`);
    expect(list.body.items.map((e: { id: string }) => e.id)).toEqual([only.entry.id]);
  });

  it("compra no dia do fechamento vai para a fatura seguinte, e a mesma fatura é reaproveitada", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const onClosing = await buy(ana, card.id, { amount: 1_000, date: "2026-03-10" });
    const later = await buy(ana, card.id, { amount: 2_000, date: "2026-04-02" });
    expect(onClosing.installments[0]).toMatchObject({
      invoiceMonth: "2026-04",
      dueOn: "2026-04-20",
    });
    expect(later.installments[0]).toMatchObject({ invoiceMonth: "2026-04" });
    expect(await t.prisma.invoice.count({ where: { cardAccountId: card.id } })).toBe(1);
  });

  it("a fatura que já existe guarda as datas dela, mesmo depois de mudar os dias do cartão", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    await buy(ana, card.id, { amount: 1_000, date: "2026-05-01" });
    const changed = await ana
      .patch(`/v1/cards/${card.id}`)
      .send({ version: card.version, dueDay: 25 });
    expect(changed.status).toBe(200);
    const sameInvoice = await buy(ana, card.id, { amount: 500, date: "2026-05-02" });
    expect(sameInvoice.installments[0]).toMatchObject({
      invoiceMonth: "2026-05",
      dueOn: "2026-05-20",
    });
    const nextInvoice = await buy(ana, card.id, { amount: 500, date: "2026-05-15" });
    expect(nextInvoice.installments[0]).toMatchObject({
      invoiceMonth: "2026-06",
      dueOn: "2026-06-25",
    });
  });
});

describe("compra parcelada lança cada parcela nas faturas seguintes (RF-CAR-03)", () => {
  it("R$ 100,00 em 3x: 33,34 + 33,33 + 33,33, uma por fatura, ligadas à compra", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 31, 8);
    const purchase = await buy(ana, card.id, {
      amount: 10_000,
      date: "2026-01-31",
      installments: 3,
      description: "Fone",
    });
    expect(purchase.installments.map((i) => [i.number, i.amount, i.invoiceMonth, i.dueOn])).toEqual(
      [
        [1, 3_334, "2026-02", "2026-03-08"],
        [2, 3_333, "2026-03", "2026-04-08"],
        [3, 3_333, "2026-04", "2026-05-08"],
      ],
    );
    // Competência: um mês por parcela, a partir da data da compra (dia 31 vira o último dia do mês).
    expect(purchase.installments.map((i) => i.entry.date)).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);

    const stored = await t.prisma.installmentPurchase.findUniqueOrThrow({
      where: { id: purchase.installmentPurchaseId! },
      include: { entries: { orderBy: { installmentNumber: "asc" } } },
    });
    expect(stored).toMatchObject({
      cardAccountId: card.id,
      totalAmount: 10_000n,
      installmentCount: 3,
      description: "Fone",
    });
    expect(stored.entries.map((e) => e.installmentNumber)).toEqual([1, 2, 3]);
    expect(await t.prisma.invoice.count({ where: { cardAccountId: card.id } })).toBe(3);
    const sum = await t.prisma.movement.aggregate({
      where: { accountId: card.id },
      _sum: { amount: true },
    });
    expect(sum._sum.amount).toBe(-10_000n);
  });

  it("a lista de lançamentos diz qual é a parcela; compra à vista vem sem número", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const purchase = await buy(ana, card.id, {
      amount: 3_000,
      date: "2026-06-01",
      installments: 3,
    });
    const single = await buy(ana, card.id, { amount: 500, date: "2026-06-02" });
    expect(purchase.installments[1]!.entry).toMatchObject({
      installmentNumber: 2,
      installmentCount: 3,
    });

    const list = await ana.get(`/v1/entries?accountId=${card.id}`);
    expect(list.status).toBe(200);
    const found = new Map(
      (
        list.body.items as {
          id: string;
          installmentNumber: number | null;
          installmentCount: number | null;
        }[]
      ).map((e) => [e.id, [e.installmentNumber, e.installmentCount]]),
    );
    expect(purchase.installments.map((i) => found.get(i.entry.id))).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(found.get(single.installments[0]!.entry.id)).toEqual([null, null]);
  });

  it("parcela de compra no cartão não se edita por /v1/entries, mas vai para a lixeira", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const purchase = await buy(ana, card.id, {
      amount: 3_000,
      date: "2026-06-01",
      installments: 2,
    });
    const first = purchase.installments[0]!.entry;
    const edit = await ana
      .patch(`/v1/entries/${first.id}`)
      .send({ version: first.version, amount: 1 });
    expect(edit.status).toBe(400);
    expect(edit.body.code).toBe("not_editable");
    const [movement] = await movementsOf(first.id);
    expect(movement!.amount).toBe(-1_500n);
    expect((await ana.del(`/v1/entries/${first.id}`)).status).toBe(204);
  });
});

describe("o que a compra recusa", () => {
  it("cartão arquivado, conta que não é cartão, parcelas demais e valor menor que as parcelas", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const account = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Banco", openingBalance: 0 });
    expect(account.status).toBe(201);

    const notCard = await ana
      .post(`/v1/cards/${account.body.id}/purchases`)
      .send({ amount: 1_000, date: "2026-03-01" });
    expect(notCard.status).toBe(404);

    for (const body of [
      { amount: 1_000, date: "2026-03-01", installments: 100 },
      { amount: 1_000, date: "2026-03-01", installments: 0 },
      { amount: 2, date: "2026-03-01", installments: 3 },
      { amount: 0, date: "2026-03-01" },
      { amount: 1_000, date: "01/03/2026" },
    ]) {
      const res = await ana.post(`/v1/cards/${card.id}/purchases`).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }

    await ana.patch(`/v1/cards/${card.id}`).send({ version: card.version, archived: true });
    const archived = await ana
      .post(`/v1/cards/${card.id}/purchases`)
      .send({ amount: 1_000, date: "2026-03-01" });
    expect(archived.status).toBe(400);
    expect(archived.body.code).toBe("account_archived");
    expect(await t.prisma.invoice.count({ where: { cardAccountId: card.id } })).toBe(0);
  });

  it("categoria de entrada num gasto desfaz tudo: nem fatura, nem compra, nem parcela", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const tree = (await ana.get("/v1/categories")).body.items as { id: string; kind: string }[];
    const income = tree.find((c) => c.kind === "income")!;
    const res = await ana
      .post(`/v1/cards/${card.id}/purchases`)
      .send({ amount: 3_000, date: "2026-03-01", installments: 3, categoryId: income.id });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("category_kind_mismatch");
    expect(await t.prisma.invoice.count({ where: { cardAccountId: card.id } })).toBe(0);
    expect(await t.prisma.installmentPurchase.count({ where: { cardAccountId: card.id } })).toBe(0);
  });
});

describe("chave de idempotência (RNF-DAD-07)", () => {
  it("clique duplo com a mesma chave devolve a mesma compra e não lança duas vezes", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana, 10, 20);
    const body = { amount: 9_000, date: "2026-07-01", installments: 3 };
    const first = await ana
      .post(`/v1/cards/${card.id}/purchases`)
      .set("Idempotency-Key", "compra-cartao-001")
      .send(body);
    const second = await ana
      .post(`/v1/cards/${card.id}/purchases`)
      .set("Idempotency-Key", "compra-cartao-001")
      .send(body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body).toEqual(first.body);
    expect(await t.prisma.installmentPurchase.count({ where: { cardAccountId: card.id } })).toBe(1);
  });
});
