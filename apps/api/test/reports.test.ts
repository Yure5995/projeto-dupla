import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Relatórios na API (M3-24, RF-REL-01 a 04 e 06). As contas são do motor (M3-23); aqui se confere que a
// API busca os lançamentos certos da pessoa, aplica os filtros, soma a subcategoria na principal e põe
// os nomes.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Pessoa nova com uma conta corrente, e atalhos para categorias, tags, cartão e lançamentos. */
async function person(label: string) {
  const user = await t.signIn(label);
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Conta", openingBalance: 100_000 });
  expect(account.status).toBe(201);
  const accountId = account.body.id as string;

  const category = async (name: string, parentId?: string) => {
    const res = await user
      .post("/v1/categories")
      .send(parentId ? { name, parentId } : { name, kind: "expense" });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const tag = async (name: string) => {
    const res = await user.post("/v1/tags").send({ name });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const card = async () => {
    const res = await user
      .post("/v1/cards")
      .send({ name: "Cartão", creditLimit: 500_000, closingDay: 10, dueDay: 20 });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const entry = async (body: Record<string, unknown>) => {
    const res = await user.post("/v1/entries").send({ accountId, ...body });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as { id: string };
  };
  const spend = (amount: number, date: string, extra: Record<string, unknown> = {}) =>
    entry({ kind: "expense", amount, date, ...extra });
  const earn = (amount: number, date: string) => entry({ kind: "income", amount, date });

  return { user, accountId, category, tag, card, entry, spend, earn };
}

const report = (user: TestUser, month: string, query = "") =>
  user.get(`/v1/reports/${month}${query ? `?${query}` : ""}`);

describe("relatórios do mês (RF-REL-01 a 04)", () => {
  it("traz os quatro relatórios com os nomes, a subcategoria somada na principal", async () => {
    const { user, category, spend, earn, entry } = await person("rel-quatro");
    const fun = await category("Diversão");
    const bar = await category("Boteco", fun);
    const market = await category("Feirinha");

    // Abril e maio entram na média da comparação; junho é o mês do relatório.
    await earn(300_000, "2026-04-05");
    await spend(20_000, "2026-04-10", { categoryId: market });
    await spend(40_000, "2026-05-10", { categoryId: market });
    await earn(500_000, "2026-06-05");
    await spend(50_000, "2026-06-03", { categoryId: bar, description: "Aniversário" });
    await spend(30_000, "2026-06-04", { categoryId: fun });
    await spend(60_000, "2026-06-05", { categoryId: market, description: "Feira grande" });
    await spend(5_000, "2026-06-06", { description: "Sem categoria" });
    await entry({
      kind: "expense",
      amount: 10_000,
      date: "2026-06-07",
      categories: [
        { categoryId: market, amount: 7_000 },
        { categoryId: bar, amount: 3_000 },
      ],
    });
    await spend(70_000, "2026-07-02", { categoryId: market }); // outro mês
    const removed = await spend(99_999, "2026-06-08", { categoryId: market });
    expect((await user.del(`/v1/entries/${removed.id}`)).status).toBe(204);

    const res = await report(user, "2026-06");
    expect(res.status).toBe(200);
    expect(res.body.month).toBe("2026-06");
    expect(res.body.filters).toEqual({ accountIds: [], cardIds: [], categoryIds: [], tagIds: [] });

    expect(res.body.byCategory).toEqual({
      total: 155_000,
      categories: [
        { categoryId: fun, name: "Diversão", amount: 83_000, share: 5_355 },
        { categoryId: market, name: "Feirinha", amount: 67_000, share: 4_323 },
        { categoryId: null, name: null, amount: 5_000, share: 322 },
      ],
    });

    expect(res.body.last12Months).toHaveLength(12);
    expect(res.body.last12Months[0]).toEqual({
      month: "2025-07",
      income: 0,
      expense: 0,
      surplus: 0,
    });
    expect(res.body.last12Months.slice(-3)).toEqual([
      { month: "2026-04", income: 300_000, expense: 20_000, surplus: 280_000 },
      { month: "2026-05", income: 0, expense: 40_000, surplus: -40_000 },
      { month: "2026-06", income: 500_000, expense: 155_000, surplus: 345_000 },
    ]);

    // Começou em abril: a média usa abril e maio, não março.
    expect(res.body.comparison.monthsUsed).toBe(2);
    expect(res.body.comparison.categories).toEqual([
      {
        categoryId: fun,
        name: "Diversão",
        current: 83_000,
        average: 0,
        difference: 83_000,
        change: null,
      },
      {
        categoryId: market,
        name: "Feirinha",
        current: 67_000,
        average: 30_000,
        difference: 37_000,
        change: 12_333,
      },
      {
        categoryId: null,
        name: null,
        current: 5_000,
        average: 0,
        difference: 5_000,
        change: null,
      },
    ]);

    expect(res.body.biggest).toEqual([
      {
        entryId: expect.any(String),
        date: "2026-06-05",
        description: "Feira grande",
        amount: 60_000,
        categories: [{ categoryId: market, name: "Feirinha" }],
      },
      {
        entryId: expect.any(String),
        date: "2026-06-03",
        description: "Aniversário",
        amount: 50_000,
        categories: [{ categoryId: fun, name: "Diversão" }],
      },
      expect.objectContaining({ amount: 30_000 }),
      {
        entryId: expect.any(String),
        date: "2026-06-07",
        description: null,
        amount: 10_000,
        categories: [
          { categoryId: market, name: "Feirinha" },
          { categoryId: fun, name: "Diversão" },
        ],
      },
      expect.objectContaining({ amount: 5_000, categories: [{ categoryId: null, name: null }] }),
    ]);
  });

  it("conta o que está a pagar e deixa transferência de fora", async () => {
    const { user, accountId, spend } = await person("rel-regras");
    const savings = await user
      .post("/v1/accounts")
      .send({ kind: "savings", name: "Poupança", openingBalance: 0 });
    expect(savings.status).toBe(201);
    await spend(10_000, "2026-06-10", { paid: false, dueOn: "2026-06-25" });
    const transfer = await user.post("/v1/transfers").send({
      fromAccountId: accountId,
      toAccountId: savings.body.id,
      amount: 50_000,
      date: "2026-06-11",
    });
    expect(transfer.status).toBe(201);

    const res = await report(user, "2026-06");
    expect(res.body.byCategory.total).toBe(10_000);
    expect(res.body.last12Months.at(-1)).toMatchObject({ income: 0, expense: 10_000 });
  });

  it("pessoa sem lançamento recebe os relatórios zerados", async () => {
    const { user } = await person("rel-vazio");
    const res = await report(user, "2026-06");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      byCategory: { total: 0, categories: [] },
      comparison: { categories: [] },
      biggest: [],
    });
    expect(res.body.last12Months).toHaveLength(12);
  });
});

describe("filtros (RF-REL-06)", () => {
  it("por conta e por cartão: só o que mexeu no dinheiro daquele lugar", async () => {
    const { user, accountId, card, spend } = await person("rel-conta");
    const cardId = await card();
    await spend(10_000, "2026-06-03");
    const bought = await user
      .post(`/v1/cards/${cardId}/purchases`)
      .send({ amount: 4_000, date: "2026-06-04", description: "Livraria" });
    expect(bought.status).toBe(201);

    const onAccount = await report(user, "2026-06", `accountId=${accountId}`);
    expect(onAccount.status).toBe(200);
    expect(onAccount.body.byCategory.total).toBe(10_000);
    expect(onAccount.body.filters.accountIds).toEqual([accountId]);

    const onCard = await report(user, "2026-06", `cardId=${cardId}`);
    expect(onCard.body.byCategory.total).toBe(4_000);
    expect(onCard.body.biggest).toEqual([
      expect.objectContaining({ description: "Livraria", amount: 4_000 }),
    ]);

    const both = await report(user, "2026-06", `accountId=${accountId}&cardId=${cardId}`);
    expect(both.body.byCategory.total).toBe(14_000);
  });

  it("por categoria: a principal leva as subcategorias, e o dividido conta só a parte filtrada", async () => {
    const { user, category, spend, entry } = await person("rel-categoria");
    const fun = await category("Diversão");
    const bar = await category("Boteco", fun);
    const market = await category("Feirinha");
    await spend(20_000, "2026-06-03", { categoryId: bar });
    await spend(8_000, "2026-06-04", { categoryId: fun });
    await spend(50_000, "2026-06-05", { categoryId: market });
    await spend(1_000, "2026-06-06");
    await entry({
      kind: "expense",
      amount: 10_000,
      date: "2026-06-07",
      categories: [
        { categoryId: market, amount: 6_000 },
        { categoryId: bar, amount: 4_000 },
      ],
    });

    const byMain = await report(user, "2026-06", `categoryId=${fun}`);
    expect(byMain.body.byCategory.categories).toEqual([
      { categoryId: fun, name: "Diversão", amount: 32_000, share: 10_000 },
    ]);
    // O gasto dividido aparece com o valor da parte filtrada.
    expect(byMain.body.biggest.map((b: { amount: number }) => b.amount)).toEqual([
      20_000, 8_000, 4_000,
    ]);

    const bySub = await report(user, "2026-06", `categoryId=${bar}`);
    expect(bySub.body.byCategory.total).toBe(24_000);

    const twoCategories = await report(user, "2026-06", `categoryId=${bar}&categoryId=${market}`);
    expect(twoCategories.body.byCategory.total).toBe(80_000);
  });

  it("por tag, e filtros diferentes valem juntos", async () => {
    const { user, accountId, tag, spend } = await person("rel-tag");
    const wallet = await user
      .post("/v1/accounts")
      .send({ kind: "digital_wallet", name: "Carteira", openingBalance: 100_000 });
    expect(wallet.status).toBe(201);
    const trip = await tag("Viagem");
    const work = await tag("Trabalho");
    await spend(30_000, "2026-06-03", { tagIds: [trip] });
    await spend(7_000, "2026-06-04", { tagIds: [work] });
    await spend(2_000, "2026-06-05");
    await spend(9_000, "2026-06-06", { tagIds: [trip], accountId: wallet.body.id });

    expect((await report(user, "2026-06", `tagId=${trip}`)).body.byCategory.total).toBe(39_000);
    expect(
      (await report(user, "2026-06", `tagId=${trip}&tagId=${work}`)).body.byCategory.total,
    ).toBe(46_000);
    const tripOnAccount = await report(user, "2026-06", `tagId=${trip}&accountId=${accountId}`);
    expect(tripOnAccount.body.byCategory.total).toBe(30_000);
    // O mesmo id duas vezes conta uma vez só.
    const repeated = await report(user, "2026-06", `tagId=${trip}&tagId=${trip}`);
    expect(repeated.body.filters.tagIds).toEqual([trip]);
  });

  it("recusa mês inválido, id que não é id, cartão no lugar de conta e filtro desconhecido", async () => {
    const { user, accountId, card } = await person("rel-invalido");
    const cardId = await card();
    expect((await report(user, "2026-13")).status).toBe(400);
    expect((await report(user, "2026-06", "tagId=abc")).status).toBe(400);
    expect((await report(user, "2026-06", "from=2026-01-01")).status).toBe(400);

    const cardAsAccount = await report(user, "2026-06", `accountId=${cardId}`);
    expect(cardAsAccount.status).toBe(404);
    expect(cardAsAccount.body.message).toBe("Não encontramos essa conta.");
    const accountAsCard = await report(user, "2026-06", `cardId=${accountId}`);
    expect(accountAsCard.status).toBe(404);
    expect(accountAsCard.body.message).toBe("Não encontramos esse cartão.");
    expect((await report(user, "2026-06", `categoryId=${randomUUID()}`)).status).toBe(404);
    expect((await report(user, "2026-06", `tagId=${randomUUID()}`)).status).toBe(404);
  });
});
