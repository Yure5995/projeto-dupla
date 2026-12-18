import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Dividir um lançamento em várias categorias (M3-22, RF-LAN-10). A categoria única fica no entries.test.ts.

interface Line {
  categoryId: string;
  amount: number;
}
interface Entry {
  id: string;
  amount: number;
  categoryId: string | null;
  categories: Line[];
  version: number;
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Pessoa com uma conta e três categorias de gasto: mercado, limpeza e farmácia. */
async function setup() {
  const user = await t.signIn("ana");
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Banco", openingBalance: 100_000, openingDate: "2026-11-01" });
  expect(account.status).toBe(201);
  const category = async (name: string, kind = "expense") => {
    const res = await user.post("/v1/categories").send({ name, kind });
    expect(res.status).toBe(201);
    return res.body as { id: string; version: number };
  };
  return {
    user,
    accountId: account.body.id as string,
    market: (await category("Feira")).id,
    cleaning: (await category("Limpeza")).id,
    pharmacy: await category("Remédios"),
    salary: (await category("Bico", "income")).id,
  };
}

const create = async (user: TestUser, body: Record<string, unknown>) => {
  const res = await user.post("/v1/entries").send({ kind: "expense", date: "2026-12-05", ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Entry;
};

const sorted = (lines: Line[]) =>
  [...lines].sort((a, b) => a.categoryId.localeCompare(b.categoryId));

describe("dividir em categorias (RF-LAN-10)", () => {
  it("grava a divisão, devolve as linhas e o orçamento conta cada parte na sua categoria", async () => {
    const { user, accountId, market, cleaning } = await setup();
    const entry = await create(user, {
      amount: 10_000,
      accountId,
      categories: [
        { categoryId: market, amount: 8_000 },
        { categoryId: cleaning, amount: 2_000 },
      ],
    });
    expect(sorted(entry.categories)).toEqual(
      sorted([
        { categoryId: market, amount: 8_000 },
        { categoryId: cleaning, amount: 2_000 },
      ]),
    );
    expect(entry.categories.map((l) => l.categoryId)).toContain(entry.categoryId);

    const budget = await user.put("/v1/budgets/2026-12").send({
      limits: [
        { categoryId: market, amount: 50_000 },
        { categoryId: cleaning, amount: 50_000 },
      ],
    });
    expect(budget.status).toBe(200);
    const spent = Object.fromEntries(
      (budget.body.categories as { categoryId: string; spent: number }[]).map((c) => [
        c.categoryId,
        c.spent,
      ]),
    );
    expect(spent).toEqual({ [market]: 8_000, [cleaning]: 2_000 });
  });

  it("a categoria única continua igual, agora com a linha em `categories`", async () => {
    const { user, accountId, market } = await setup();
    const entry = await create(user, { amount: 3_000, accountId, categoryId: market });
    expect(entry).toMatchObject({
      categoryId: market,
      categories: [{ categoryId: market, amount: 3_000 }],
    });
    const plain = await create(user, { amount: 1_000, accountId });
    expect(plain).toMatchObject({ categoryId: null, categories: [] });
  });

  it("recusa soma que não bate, categoria repetida e os dois campos juntos", async () => {
    const { user, accountId, market, cleaning } = await setup();
    const base = { kind: "expense", amount: 10_000, date: "2026-12-05", accountId };

    const short = await user.post("/v1/entries").send({
      ...base,
      categories: [
        { categoryId: market, amount: 8_000 },
        { categoryId: cleaning, amount: 1_000 },
      ],
    });
    expect(short.status).toBe(400);
    expect(short.body.code).toBe("split_mismatch");

    const repeated = await user.post("/v1/entries").send({
      ...base,
      categories: [
        { categoryId: market, amount: 5_000 },
        { categoryId: market, amount: 5_000 },
      ],
    });
    expect(repeated.status).toBe(400);

    const both = await user.post("/v1/entries").send({
      ...base,
      categoryId: market,
      categories: [{ categoryId: market, amount: 10_000 }],
    });
    expect(both.status).toBe(400);

    const empty = await user.post("/v1/entries").send({ ...base, categories: [] });
    expect(empty.status).toBe(400);
  });

  it("cada linha segue as regras da categoria: do mesmo tipo e não oculta", async () => {
    const { user, accountId, market, salary, pharmacy } = await setup();
    const base = { kind: "expense", amount: 10_000, date: "2026-12-05", accountId };
    const mixed = await user.post("/v1/entries").send({
      ...base,
      categories: [
        { categoryId: market, amount: 5_000 },
        { categoryId: salary, amount: 5_000 },
      ],
    });
    expect(mixed.status).toBe(400);
    expect(mixed.body.code).toBe("category_kind_mismatch");

    const hide = await user
      .patch(`/v1/categories/${pharmacy.id}`)
      .send({ version: pharmacy.version, hidden: true });
    expect(hide.status).toBe(200);
    const hidden = await user.post("/v1/entries").send({
      ...base,
      categories: [
        { categoryId: market, amount: 5_000 },
        { categoryId: pharmacy.id, amount: 5_000 },
      ],
    });
    expect(hidden.status).toBe(400);
    expect(hidden.body.code).toBe("category_hidden");
  });
});

describe("editar a divisão", () => {
  it("troca a divisão inteira e guarda antes e depois no histórico", async () => {
    const { user, accountId, market, cleaning } = await setup();
    const entry = await create(user, { amount: 10_000, accountId, categoryId: market });
    const split = await user.patch(`/v1/entries/${entry.id}`).send({
      version: entry.version,
      amount: 12_000,
      categories: [
        { categoryId: market, amount: 9_000 },
        { categoryId: cleaning, amount: 3_000 },
      ],
    });
    expect(split.status, JSON.stringify(split.body)).toBe(200);
    expect(split.body.amount).toBe(12_000);
    expect(sorted(split.body.categories)).toEqual(
      sorted([
        { categoryId: market, amount: 9_000 },
        { categoryId: cleaning, amount: 3_000 },
      ]),
    );

    const logs = await t.prisma.auditLog.findMany({
      where: { entityType: "entry", entityId: entry.id, action: "update" },
      select: { changes: true },
    });
    const change = (logs[0]!.changes as unknown as { categories: [Line[], Line[]] }).categories;
    expect(change[0]).toEqual([{ categoryId: market, amount: 10_000 }]);
    expect(sorted(change[1])).toEqual(sorted(split.body.categories));
  });

  it("com o valor dividido, mudar só o valor pede a divisão nova", async () => {
    const { user, accountId, market, cleaning } = await setup();
    const entry = await create(user, {
      amount: 10_000,
      accountId,
      categories: [
        { categoryId: market, amount: 8_000 },
        { categoryId: cleaning, amount: 2_000 },
      ],
    });
    const amountOnly = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: entry.version, amount: 11_000 });
    expect(amountOnly.status).toBe(400);
    expect(amountOnly.body.code).toBe("split_needs_lines");

    // Mudar outra coisa mantém a divisão.
    const described = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: entry.version, description: "Mercado do mês" });
    expect(described.status).toBe(200);
    expect(sorted(described.body.categories)).toEqual(sorted(entry.categories));

    // A soma da divisão nova também tem que bater.
    const wrong = await user.patch(`/v1/entries/${entry.id}`).send({
      version: described.body.version,
      categories: [{ categoryId: market, amount: 9_000 }],
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe("split_mismatch");
  });

  it("`categoryId` junta tudo numa categoria e `null` tira todas", async () => {
    const { user, accountId, market, cleaning } = await setup();
    const entry = await create(user, {
      amount: 10_000,
      accountId,
      categories: [
        { categoryId: market, amount: 8_000 },
        { categoryId: cleaning, amount: 2_000 },
      ],
    });
    const single = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: entry.version, categoryId: cleaning });
    expect(single.body).toMatchObject({
      categoryId: cleaning,
      categories: [{ categoryId: cleaning, amount: 10_000 }],
    });
    // Com uma categoria só, ela acompanha o valor novo.
    const bigger = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: single.body.version, amount: 15_000 });
    expect(bigger.body.categories).toEqual([{ categoryId: cleaning, amount: 15_000 }]);

    const none = await user
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: bigger.body.version, categoryId: null });
    expect(none.body).toMatchObject({ categoryId: null, categories: [] });
  });

  it("uma categoria que ficou oculta depois continua valendo nas linhas que já tinha", async () => {
    const { user, accountId, market, pharmacy } = await setup();
    const entry = await create(user, {
      amount: 10_000,
      accountId,
      categories: [
        { categoryId: market, amount: 6_000 },
        { categoryId: pharmacy.id, amount: 4_000 },
      ],
    });
    await user
      .patch(`/v1/categories/${pharmacy.id}`)
      .send({ version: pharmacy.version, hidden: true });
    const moved = await user.patch(`/v1/entries/${entry.id}`).send({
      version: entry.version,
      categories: [
        { categoryId: market, amount: 5_000 },
        { categoryId: pharmacy.id, amount: 5_000 },
      ],
    });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
  });
});
