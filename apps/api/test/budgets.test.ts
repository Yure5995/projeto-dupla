import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { BudgetsService } from "../src/budgets/budgets.service";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Orçamento na API (M3-02, RF-ORC-01, RF-ORC-03, RF-ORC-04, RF-ORC-05). As contas são do motor (M3-01);
// aqui se confere que a API busca os dados certos da pessoa e salva o que ela escolheu.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Pessoa nova com uma conta, e atalhos para criar categorias, gastos e entradas. */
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
  const entry = async (body: Record<string, unknown>) => {
    const res = await user.post("/v1/entries").send({ accountId, ...body });
    expect(res.status).toBe(201);
    return res.body as { id: string; version: number };
  };
  const spend = (amount: number, date: string, categoryId?: string, extra = {}) =>
    entry({ kind: "expense", amount, date, ...(categoryId ? { categoryId } : {}), ...extra });
  const earn = (amount: number, date: string) => entry({ kind: "income", amount, date });

  return { user, category, spend, earn };
}

describe("valor livre do mês (RF-ORC-01)", () => {
  it("sem orçamento salvo: entra menos sai do mês, com o que está a pagar", async () => {
    const { user, spend, earn } = await person("livre");
    await earn(500_000, "2026-06-05");
    await spend(120_000, "2026-06-10");
    await spend(30_000, "2026-06-20", undefined, { paid: false, dueOn: "2026-06-25" });
    await spend(70_000, "2026-07-01"); // outro mês

    const res = await user.get("/v1/budgets/2026-06");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: "2026-06",
      exists: false,
      version: null,
      // Mês passado conta como o último dia: tudo que sobrou cabe nele.
      free: {
        month: "2026-06",
        income: 500_000,
        committed: 150_000,
        reserve: 0,
        free: 350_000,
        daysLeft: 1,
        perDay: 350_000,
      },
      categories: [],
    });
  });

  it("no mês de hoje divide pelos dias que faltam; mês futuro conta o mês inteiro", async () => {
    const { user, spend, earn } = await person("hoje");
    await earn(310_000, "2026-08-01");
    await spend(10_000, "2026-08-02");
    const service = t.app.get(BudgetsService);

    const today = await service.get(user.id, "2026-08", "2026-08-11");
    expect(today.free).toMatchObject({ free: 300_000, daysLeft: 21, perDay: 14_285 });

    const future = await service.get(user.id, "2026-08", "2026-07-20");
    expect(future.free).toMatchObject({ daysLeft: 31, perDay: 9_677 });
  });
});

describe("limites por categoria (RF-ORC-03)", () => {
  it("salva, soma a subcategoria na principal e avisa aos 80% e aos 100%", async () => {
    const { user, category, spend, earn } = await person("limites");
    const fun = await category("Diversão");
    const bar = await category("Boteco", fun);
    const market = await category("Feirinha");
    await earn(400_000, "2026-06-01");
    await spend(50_000, "2026-06-03", bar);
    await spend(30_000, "2026-06-04", fun);
    await spend(40_000, "2026-06-05", market);
    await spend(70_000, "2026-07-02", market); // outro mês
    const removed = await spend(99_999, "2026-06-06", market);
    expect((await user.del(`/v1/entries/${removed.id}`)).status).toBe(204);

    const res = await user.put("/v1/budgets/2026-06").send({
      reserve: 20_000,
      limits: [
        { categoryId: market, amount: 40_000 },
        { categoryId: fun, amount: 100_000 },
        { categoryId: bar, amount: 100_000 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ month: "2026-06", exists: true, version: 1 });
    expect(res.body.free).toMatchObject({
      income: 400_000,
      committed: 120_000,
      reserve: 20_000,
      free: 260_000,
    });
    expect(res.body.categories).toEqual([
      {
        categoryId: bar,
        name: "Boteco",
        limit: 100_000,
        spent: 50_000,
        remaining: 50_000,
        used: 5_000,
        level: "ok",
      },
      {
        categoryId: fun,
        name: "Diversão",
        limit: 100_000,
        spent: 80_000,
        remaining: 20_000,
        used: 8_000,
        level: "warning",
      },
      {
        categoryId: market,
        name: "Feirinha",
        limit: 40_000,
        spent: 40_000,
        remaining: 0,
        used: 10_000,
        level: "exceeded",
      },
    ]);
    expect((await user.get("/v1/budgets/2026-06")).body).toEqual(res.body);
  });

  it("troca a lista inteira, mantém o valor guardado e recusa versão velha", async () => {
    const { user, category } = await person("versao");
    const fun = await category("Diversão");
    const market = await category("Feirinha");
    const first = await user.put("/v1/budgets/2026-06").send({
      reserve: 15_000,
      limits: [
        { categoryId: fun, amount: 10_000 },
        { categoryId: market, amount: 20_000 },
      ],
    });
    expect(first.body.version).toBe(1);

    const second = await user
      .put("/v1/budgets/2026-06")
      .send({ version: 1, limits: [{ categoryId: market, amount: 25_000 }] });
    expect(second.status).toBe(200);
    expect(second.body.version).toBe(2);
    expect(second.body.free.reserve).toBe(15_000);
    expect(second.body.categories.map((c: { limit: number }) => c.limit)).toEqual([25_000]);

    const stale = await user.put("/v1/budgets/2026-06").send({ version: 1, limits: [] });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    const missing = await user.put("/v1/budgets/2026-06").send({ limits: [] });
    expect(missing.status).toBe(409);
    const notYet = await user.put("/v1/budgets/2026-05").send({ version: 1, limits: [] });
    expect(notYet.status).toBe(409);
    expect((await user.get("/v1/budgets/2026-06")).body.version).toBe(2);
  });

  it("recusa categoria de entrada, desconhecida ou repetida, valor zero e mês errado", async () => {
    const { user, category } = await person("recusa");
    const market = await category("Feirinha");
    const income = await user.post("/v1/categories").send({ name: "Bico", kind: "income" });
    const put = (limits: unknown) => user.put("/v1/budgets/2026-06").send({ limits });

    const incomeRes = await put([{ categoryId: income.body.id, amount: 1_000 }]);
    expect(incomeRes.status).toBe(400);
    expect(incomeRes.body.code).toBe("invalid_category");
    const unknown = await put([{ categoryId: randomUUID(), amount: 1_000 }]);
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe("not_found");
    const repeated = await put([
      { categoryId: market, amount: 1_000 },
      { categoryId: market, amount: 2_000 },
    ]);
    expect(repeated.status).toBe(400);
    expect((await put([{ categoryId: market, amount: 0 }])).status).toBe(400);
    expect((await user.put("/v1/budgets/2026-13").send({ limits: [] })).status).toBe(400);
    expect((await user.get("/v1/budgets/2026-6")).status).toBe(400);
    expect((await user.get("/v1/budgets/2026-06")).body.exists).toBe(false);
  });

  it("o banco recusa limite zero e valor guardado negativo", async () => {
    const { user, category } = await person("banco");
    const market = await category("Feirinha");
    await user.put("/v1/budgets/2026-06").send({ limits: [] });
    const budget = await t.prisma.budget.findFirstOrThrow({
      where: { space: { members: { some: { userId: user.id } } }, month: "2026-06" },
    });
    await expect(
      t.prisma.budgetLimit.create({
        data: { budgetId: budget.id, categoryId: market, amount: 0n },
      }),
    ).rejects.toThrow();
    await expect(
      t.prisma.budget.update({ where: { id: budget.id }, data: { reserve: -1n } }),
    ).rejects.toThrow();
  });
});

describe("copiar o mês anterior (RF-ORC-04)", () => {
  it("copia limites e valor guardado, uma vez só", async () => {
    const { user, category } = await person("copia");
    const market = await category("Feirinha");
    await user
      .put("/v1/budgets/2026-12")
      .send({ reserve: 5_000, limits: [{ categoryId: market, amount: 30_000 }] });

    // Virada do ano: dezembro vai para janeiro.
    const copy = await user.post("/v1/budgets/2027-01/copy");
    expect(copy.status).toBe(201);
    expect(copy.body).toMatchObject({ month: "2027-01", exists: true, version: 1 });
    expect(copy.body.free.reserve).toBe(5_000);
    expect(copy.body.categories).toMatchObject([{ categoryId: market, limit: 30_000, spent: 0 }]);

    const again = await user.post("/v1/budgets/2027-01/copy");
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("already_exists");
    const empty = await user.post("/v1/budgets/2027-03/copy");
    expect(empty.status).toBe(404);
    expect(empty.body.code).toBe("nothing_to_copy");
  });
});

describe("sugestão de orçamento (RF-ORC-05)", () => {
  it("média dos meses já acompanhados, por categoria principal, sem salvar", async () => {
    const { user, category, spend } = await person("sugestao");
    const fun = await category("Diversão");
    const bar = await category("Boteco", fun);
    const market = await category("Feirinha");
    await spend(60_000, "2026-05-10", bar); // primeiro lançamento: maio
    await spend(20_000, "2026-06-02", fun);
    await spend(90_000, "2026-06-15", market);
    await spend(50_000, "2026-06-16"); // sem categoria
    await spend(1_000_000, "2026-07-01", market); // o próprio mês não entra

    const res = await user.get("/v1/budgets/2026-07/suggestion");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: "2026-07",
      monthsUsed: 2,
      categories: [
        { categoryId: market, name: "Feirinha", amount: 45_000 },
        { categoryId: fun, name: "Diversão", amount: 40_000 },
      ],
    });
    expect((await user.get("/v1/budgets/2026-07")).body.exists).toBe(false);

    const firstMonth = await user.get("/v1/budgets/2026-05/suggestion");
    expect(firstMonth.body).toEqual({ month: "2026-05", monthsUsed: 0, categories: [] });
  });
});

describe("eventos de uso", () => {
  it("conta orçamento salvo e copiado, sem dizer quem", async () => {
    const { user, category } = await person("evento");
    const market = await category("Feirinha");
    const count = () => t.prisma.usageEvent.count({ where: { name: "budget_saved" } });
    const before = await count();
    await user.put("/v1/budgets/2026-10").send({ limits: [{ categoryId: market, amount: 1_000 }] });
    await user.post("/v1/budgets/2026-11/copy");
    expect(await count()).toBe(before + 2);
    const last = await t.prisma.usageEvent.findMany({
      where: { name: "budget_saved" },
      orderBy: { id: "desc" },
      take: 2,
    });
    expect(last.map((e) => e.properties)).toEqual(
      expect.arrayContaining([
        { limits: 1, copied: false },
        { limits: 1, copied: true },
      ]),
    );
  });
});
