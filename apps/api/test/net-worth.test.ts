import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { addMonthsCivil, civilDateToDb, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Patrimônio (M3-29, RF-PAT-01 e 02). "Outro usuário não acessa" fica no ownership.test.ts.

interface Item {
  id: string;
  kind: "investment" | "asset";
  name: string;
  value: number;
  archived: boolean;
  version: number;
}

interface Overview {
  netWorth: number;
  have: { total: number; accounts: number; investments: number; assets: number };
  owe: { total: number; cards: number; debts: number; negativeAccounts: number };
  investments: Item[];
  assets: Item[];
  cards: { id: string; name: string; amount: number; estimated: boolean }[];
  debts: { id: string; kind: string; name: string | null; amount: number; estimated: boolean }[];
  hasEstimates: boolean;
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const overview = async (user: TestUser) => {
  const res = await user.get("/v1/net-worth");
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Overview;
};

const createItem = async (user: TestUser, body: Record<string, unknown>) => {
  const res = await user.post("/v1/net-worth/items").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Item;
};

const account = async (user: TestUser, name: string, openingBalance: number) => {
  const res = await user.post("/v1/accounts").send({ kind: "checking", name, openingBalance });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { id: string };
};

describe("cadastrar investimentos e bens (RF-PAT-02)", () => {
  it("cria com o valor, que entra no patrimônio e não aparece entre as contas de dinheiro", async () => {
    const user = await t.signIn("ana");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    try {
      const fund = await createItem(user, {
        kind: "investment",
        name: "Tesouro",
        value: 1_000_000,
      });
      expect(fund).toMatchObject({ kind: "investment", name: "Tesouro", value: 1_000_000 });
      expect(track).toHaveBeenCalledWith("net_worth_item_created", {
        kind: "investment",
        isFirst: true,
      });
    } finally {
      track.mockRestore();
    }
    await createItem(user, { kind: "asset", name: "Carro", value: 4_500_000 });

    const view = await overview(user);
    expect(view.investments.map((i) => i.name)).toEqual(["Tesouro"]);
    expect(view.assets.map((i) => i.name)).toEqual(["Carro"]);
    expect(view.have).toEqual({
      total: 5_500_000,
      accounts: 0,
      investments: 1_000_000,
      assets: 4_500_000,
    });
    expect(view.netWorth).toBe(5_500_000);

    const accounts = await user.get("/v1/accounts");
    expect(accounts.body).toEqual({ items: [], total: 0 });
  });

  it("valor zero não vira lançamento e o item aparece com R$ 0,00", async () => {
    const user = await t.signIn("ana");
    const item = await createItem(user, { kind: "asset", name: "Moto", value: 0 });
    expect(item.value).toBe(0);
    expect(await t.prisma.movement.count({ where: { accountId: item.id } })).toBe(0);
    expect((await overview(user)).assets).toEqual([item]);
  });

  it("recusa data futura, valor negativo, tipo de conta de dinheiro e nome repetido", async () => {
    const user = await t.signIn("ana");
    const future = await user
      .post("/v1/net-worth/items")
      .send({ kind: "asset", name: "Casa", value: 100, valueDate: "2999-01-01" });
    expect(future.status).toBe(400);
    expect(future.body.code).toBe("value_date_in_future");

    const negative = await user
      .post("/v1/net-worth/items")
      .send({ kind: "asset", name: "Casa", value: -1 });
    expect(negative.status).toBe(400);

    const cash = await user
      .post("/v1/net-worth/items")
      .send({ kind: "checking", name: "Casa", value: 100 });
    expect(cash.status).toBe(400);

    await account(user, "Nubank", 0);
    const clash = await user
      .post("/v1/net-worth/items")
      .send({ kind: "investment", name: "nubank", value: 100 });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe("name_taken");
  });

  it("atualizar o valor é um ajuste da conta, com o valor de antes e o de depois", async () => {
    const user = await t.signIn("ana");
    const car = await createItem(user, { kind: "asset", name: "Carro", value: 5_000_000 });
    const res = await user
      .post(`/v1/accounts/${car.id}/adjustments`)
      .set("Idempotency-Key", randomUUID())
      .send({ balance: 4_600_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const view = await overview(user);
    expect(view.assets[0]?.value).toBe(4_600_000);
    expect(view.netWorth).toBe(4_600_000);
  });

  it("renomeia, arquiva (sai da conta) e desarquiva; versão antiga é recusada", async () => {
    const user = await t.signIn("ana");
    const item = await createItem(user, { kind: "investment", name: "CDB", value: 200_000 });

    const renamed = await user
      .patch(`/v1/net-worth/items/${item.id}`)
      .send({ version: item.version, name: "CDB 120%" });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: "CDB 120%", value: 200_000, version: 2 });

    const stale = await user
      .patch(`/v1/net-worth/items/${item.id}`)
      .send({ version: item.version, archived: true });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");

    const archived = await user
      .patch(`/v1/net-worth/items/${item.id}`)
      .send({ version: 2, archived: true });
    expect(archived.body.archived).toBe(true);
    expect((await overview(user)).have.investments).toBe(0);

    const back = await user
      .patch(`/v1/net-worth/items/${item.id}`)
      .send({ version: 3, archived: false });
    expect(back.body.archived).toBe(false);
    expect((await overview(user)).have.investments).toBe(200_000);
  });

  it("não mexe numa conta de dinheiro pela rota do patrimônio", async () => {
    const user = await t.signIn("ana");
    const checking = await account(user, "Corrente", 100);
    const res = await user
      .patch(`/v1/net-worth/items/${checking.id}`)
      .send({ version: 1, name: "Outro nome" });
    expect(res.status).toBe(404);
  });
});

describe("o que tem menos o que deve (RF-PAT-01)", () => {
  it("soma contas, investimentos e bens e tira cartão, dívidas e contas no negativo", async () => {
    const user = await t.signIn("ana");
    await account(user, "Corrente", 300_000);
    await account(user, "Especial", -50_000);
    await createItem(user, { kind: "investment", name: "Tesouro", value: 1_000_000 });
    await createItem(user, { kind: "asset", name: "Carro", value: 4_000_000 });

    const card = await user
      .post("/v1/cards")
      .send({ name: "Cartão", creditLimit: 500_000, closingDay: 5, dueDay: 12 });
    expect(card.status, JSON.stringify(card.body)).toBe(201);
    const purchase = await user
      .post(`/v1/cards/${card.body.id}/purchases`)
      .send({ amount: 120_000, date: todayInSaoPaulo(), installments: 3 });
    expect(purchase.status, JSON.stringify(purchase.body)).toBe(201);

    const diagnosis = await user
      .post("/v1/diagnosis")
      .set("Idempotency-Key", randomUUID())
      .send({
        goal: "car",
        durationSeconds: 30,
        incomes: [],
        fixedExpenses: [],
        debts: [
          {
            kind: "financing",
            monthlyPayment: 150_000,
            remainingInstallments: 10,
            remainingPrincipal: 1_200_000,
            monthlyRate: 150,
          },
          // Sem saldo devedor: entra como parcela × parcelas restantes, marcado como estimativa.
          {
            kind: "personal_loan",
            monthlyPayment: 20_000,
            remainingInstallments: 4,
            remainingPrincipal: null,
            monthlyRate: null,
          },
        ],
      });
    expect(diagnosis.status, JSON.stringify(diagnosis.body)).toBe(201);

    const view = await overview(user);
    expect(view.have).toEqual({
      total: 5_300_000,
      accounts: 300_000,
      investments: 1_000_000,
      assets: 4_000_000,
    });
    expect(view.owe).toEqual({
      total: 120_000 + 1_280_000 + 50_000,
      cards: 120_000,
      debts: 1_280_000,
      negativeAccounts: 50_000,
    });
    expect(view.netWorth).toBe(5_300_000 - 1_450_000);
    expect(view.cards).toEqual([
      { id: card.body.id, name: "Cartão", amount: 120_000, estimated: false },
    ]);
    expect(view.debts.map((d) => [d.kind, d.amount, d.estimated])).toEqual([
      ["financing", 1_200_000, false],
      ["personal_loan", 80_000, true],
    ]);
    expect(view.hasEstimates).toBe(true);
  });

  it("sem nada cadastrado, tudo é zero", async () => {
    const user = await t.signIn("ana");
    const view = await overview(user);
    expect(view).toMatchObject({ netWorth: 0, hasEstimates: false, investments: [], assets: [] });
    expect(view.owe.total).toBe(0);
  });

  it("pode ficar negativo quando deve mais do que tem", async () => {
    const user = await t.signIn("ana");
    await account(user, "Corrente", -10_000);
    expect((await overview(user)).netWorth).toBe(-10_000);
  });
});

describe("quanto tempo a reserva aguenta (RF-IDE-78)", () => {
  const runway = async (user: TestUser) => {
    const res = await user.get("/v1/net-worth/runway");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as Record<string, unknown>;
  };
  const firstDay = () => `${todayInSaoPaulo().slice(0, 7)}-01`;
  const monthsAgo = (months: number) => addMonthsCivil(firstDay(), -months);
  const spend = async (user: TestUser, body: Record<string, unknown>) => {
    const res = await user.post("/v1/entries").send({ kind: "expense", ...body });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
  };

  it("divide contas e investimentos pela média de gastos dos 3 meses anteriores", async () => {
    const user = await t.signIn("ana");
    const checking = await account(user, "Corrente", 1_200_000);
    // Usa o app há meses: os 3 meses antes do atual entram na média.
    await t.prisma.space.updateMany({
      where: { members: { some: { userId: user.id } } },
      data: { createdAt: civilDateToDb(monthsAgo(6)) },
    });
    await account(user, "Especial", -50_000);
    await createItem(user, { kind: "investment", name: "Tesouro", value: 1_100_000 });
    // Bem, item arquivado e renda não entram na conta.
    await createItem(user, { kind: "asset", name: "Carro", value: 4_000_000 });
    const old = await createItem(user, { kind: "investment", name: "Velho", value: 700_000 });
    await user.patch(`/v1/net-worth/items/${old.id}`).send({ version: 1, archived: true });
    for (const months of [1, 2, 3]) {
      await spend(user, { amount: 300_000, date: monthsAgo(months), accountId: checking.id });
    }
    await spend(user, {
      kind: "income",
      amount: 900_000,
      date: monthsAgo(1),
      accountId: checking.id,
    });

    // Corrente: 12.000 - 9.000 + 9.000 = 12.000; menos 500 do especial, mais 11.000 = 22.500.
    expect(await runway(user)).toEqual({
      reserve: 2_250_000,
      accounts: 1_150_000,
      investments: 1_100_000,
      monthlyExpense: 300_000,
      months: [1, 2, 3].map((months) => monthsAgo(months).slice(0, 7)),
      covers: { months: 7, days: 15 },
    });
  });

  it("quem começou agora usa só as contas recorrentes, e a que começa no mês que vem conta inteira", async () => {
    const user = await t.signIn("ana");
    const checking = await account(user, "Corrente", 600_000);
    const rent = await user.post("/v1/recurrences").send({
      kind: "expense",
      amount: 200_000,
      accountId: checking.id,
      frequency: "monthly",
      startDate: addMonthsCivil(firstDay(), 1),
    });
    expect(rent.status, JSON.stringify(rent.body)).toBe(201);
    expect(await runway(user)).toMatchObject({
      reserve: 600_000,
      monthlyExpense: 200_000,
      months: [],
      covers: { months: 3, days: 0 },
    });
  });

  it("sem gasto nenhum, não diz um tempo; sem dinheiro, a reserva é zero", async () => {
    const user = await t.signIn("ana");
    await account(user, "Corrente", -10_000);
    expect(await runway(user)).toMatchObject({
      reserve: 0,
      accounts: -10_000,
      monthlyExpense: 0,
      covers: null,
    });
  });
});
