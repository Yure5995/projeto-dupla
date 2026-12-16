import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { invoiceForMonth, invoiceForPurchase } from "../src/cards/card-billing";
import { addDaysCivil, addMonthsCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Faturas do cartão e limite disponível (M2-10, RF-CAR-04). "Outro usuário não acessa" fica no
// ownership.test.ts. As datas partem de hoje, porque a fatura "atual" é a que recebe a compra de hoje.

interface Invoice {
  month: string;
  opensOn: string;
  closesOn: string;
  dueOn: string;
  status: string;
  total: number;
  items: {
    entryId: string;
    date: string;
    description: string | null;
    amount: number;
    installmentNumber: number | null;
    installmentCount: number | null;
  }[];
}
interface Invoices {
  cardId: string;
  creditLimit: number;
  used: number;
  available: number;
  invoices: Invoice[];
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const billing = { closingDay: 10, dueDay: 20 };

async function newCard(user: TestUser) {
  const res = await user
    .post("/v1/cards")
    .send({ name: "Cartão", creditLimit: 500_000, ...billing });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string };
}

async function buy(user: TestUser, cardId: string, body: Record<string, unknown>) {
  const res = await user.post(`/v1/cards/${cardId}/purchases`).send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { installments: { entry: { id: string } }[] };
}

async function invoices(user: TestUser, cardId: string, query = "") {
  const res = await user.get(`/v1/cards/${cardId}/invoices${query}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Invoices;
}

const nextMonth = (month: string) => addMonthsCivil(`${month}-01`, 1).slice(0, 7);

describe("ver a fatura atual, as próximas e o limite disponível (RF-CAR-04)", () => {
  it("cartão sem compras: três faturas zeradas, com as datas do cartão, e o limite inteiro", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana);
    const view = await invoices(ana, card.id);
    const current = invoiceForPurchase(billing, todayInSaoPaulo());
    const second = nextMonth(current.month);
    expect(view).toEqual({
      cardId: card.id,
      creditLimit: 500_000,
      used: 0,
      available: 500_000,
      invoices: [
        { ...current, status: "open", total: 0, items: [] },
        { ...invoiceForMonth(billing, second), status: "open", total: 0, items: [] },
        {
          ...invoiceForMonth(billing, nextMonth(second)),
          status: "open",
          total: 0,
          items: [],
        },
      ],
    });
    expect((await invoices(ana, card.id, "?count=1")).invoices).toHaveLength(1);
  });

  it("parcelas aparecem em cada fatura e ocupam o limite inteiro da compra", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana);
    const today = todayInSaoPaulo();
    await buy(ana, card.id, { amount: 30_000, date: today, installments: 3, description: "Fone" });
    await buy(ana, card.id, { amount: 1_000, date: today, description: "Café" });

    const view = await invoices(ana, card.id);
    expect(view.used).toBe(31_000);
    expect(view.available).toBe(469_000);
    expect(view.invoices.map((i) => i.total)).toEqual([11_000, 10_000, 10_000]);
    const [first] = view.invoices as [Invoice];
    expect(first.month).toBe(invoiceForPurchase(billing, today).month);
    expect(first.items).toEqual([
      expect.objectContaining({
        description: "Fone",
        amount: 10_000,
        installmentNumber: 1,
        installmentCount: 3,
      }),
      expect.objectContaining({
        description: "Café",
        amount: 1_000,
        installmentNumber: null,
        installmentCount: null,
      }),
    ]);
    expect(view.invoices[2]!.items[0]).toMatchObject({ installmentNumber: 3, amount: 10_000 });
  });

  it("fatura fechada e não paga vem antes da atual; gasto na lixeira sai do total e libera o limite", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana);
    const longAgo = addDaysCivil(todayInSaoPaulo(), -45);
    const old = await buy(ana, card.id, { amount: 2_500, date: longAgo });
    const recent = await buy(ana, card.id, { amount: 700, date: todayInSaoPaulo() });

    const view = await invoices(ana, card.id);
    const oldMonth = invoiceForPurchase(billing, longAgo).month;
    expect(view.invoices).toHaveLength(4);
    expect(view.invoices[0]).toMatchObject({ month: oldMonth, total: 2_500 });
    expect(["closed", "overdue"]).toContain(view.invoices[0]!.status);
    expect(view.used).toBe(3_200);

    expect((await ana.del(`/v1/entries/${old.installments[0]!.entry.id}`)).status).toBe(204);
    const after = await invoices(ana, card.id);
    // Sem nada dentro, a fechada antiga some da lista.
    expect(after.invoices).toHaveLength(3);
    expect(after.used).toBe(700);
    expect(after.invoices[0]!.items.map((i) => i.entryId)).toEqual([
      recent.installments[0]!.entry.id,
    ]);
  });

  it("passar do limite deixa o disponível negativo; conta que não é cartão e count fora de 1 a 12 são recusados", async () => {
    const ana = await t.signIn("ana");
    const card = await newCard(ana);
    await buy(ana, card.id, { amount: 600_000, date: todayInSaoPaulo() });
    expect((await invoices(ana, card.id)).available).toBe(-100_000);

    const account = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Banco", openingBalance: 0 });
    expect((await ana.get(`/v1/cards/${account.body.id}/invoices`)).status).toBe(404);
    expect((await ana.get(`/v1/cards/${card.id}/invoices?count=13`)).status).toBe(400);
    expect((await ana.get(`/v1/cards/${card.id}/invoices?count=0`)).status).toBe(400);
  });
});
