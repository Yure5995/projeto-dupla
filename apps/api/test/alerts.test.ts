import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  addDaysCivil,
  addMonthsCivil,
  civilDateToDb,
  firstOfMonth,
  todayInSaoPaulo,
} from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Alertas numa rota só (M3-03, RF-ORC-03, RF-FLX-02). As contas são do orçamento (M3-02) e do fluxo
// de caixa (M3-06); aqui se confere que a rota junta os dois, na ordem certa e com o texto pronto.
// A rota usa a data de hoje de verdade, por isso as datas são contadas a partir de hoje.

let t: TestApp;
const today = todayInSaoPaulo();
const month = today.slice(0, 7);
const day = (offset: number) => addDaysCivil(today, offset);
const brDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function person(label: string, openingBalance = 100_000) {
  const user = await t.signIn(label);
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Conta", openingBalance });
  expect(account.status).toBe(201);
  const accountId = account.body.id as string;
  const entry = async (body: Record<string, unknown>) => {
    const res = await user.post("/v1/entries").send({ accountId, ...body });
    expect(res.status).toBe(201);
  };
  const category = async (name: string) => {
    const res = await user.post("/v1/categories").send({ name, kind: "expense" });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  const limits = async (list: { categoryId: string; amount: number }[]) => {
    const res = await user.put(`/v1/budgets/${month}`).send({ limits: list });
    expect(res.status).toBe(200);
  };
  return { user, accountId, entry, category, limits };
}

describe("alertas (M3-03)", () => {
  it("sem nada para avisar, a lista vem vazia", async () => {
    const { user, entry } = await person("tranquila");
    await entry({ kind: "expense", amount: 10_000, date: today });
    const res = await user.get("/v1/alerts");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ today, items: [] });
  });

  it("saldo previsto negativo: diz o dia e o saldo (RF-FLX-02)", async () => {
    const { user, entry } = await person("aperto", 50_000);
    await entry({ kind: "expense", amount: 80_000, date: today, paid: false, dueOn: day(6) });

    const res = await user.get("/v1/alerts");
    expect(res.body.items).toEqual([
      {
        kind: "negative_balance",
        level: "danger",
        date: day(6),
        balance: -30_000,
        message: `Pelo previsto, o saldo fica negativo em ${brDate(day(6))}: -R$\u00a0300,00.`,
      },
    ]);
  });

  it("limite em 80% e estourado, do mais grave para o menos grave (RF-ORC-03)", async () => {
    const { user, entry, category, limits } = await person("limites", 1_000_000);
    const market = await category("Feira");
    const fun = await category("Cinema");
    const home = await category("Reforma");
    await limits([
      { categoryId: market, amount: 50_000 },
      { categoryId: fun, amount: 10_000 },
      { categoryId: home, amount: 100_000 },
    ]);
    await entry({ kind: "expense", amount: 42_500, date: today, categoryId: market }); // 85%
    await entry({ kind: "expense", amount: 12_000, date: today, categoryId: fun }); // 120%
    await entry({ kind: "expense", amount: 79_900, date: today, categoryId: home }); // 79,9%

    const res = await user.get("/v1/alerts");
    expect(res.body.items).toEqual([
      {
        kind: "budget_exceeded",
        level: "danger",
        month,
        categoryId: fun,
        name: "Cinema",
        limit: 10_000,
        spent: 12_000,
        used: 12_000,
        message: "Cinema passou do limite do mês: R$\u00a0120,00 de R$\u00a0100,00.",
      },
      {
        kind: "budget_warning",
        level: "warning",
        month,
        categoryId: market,
        name: "Feira",
        limit: 50_000,
        spent: 42_500,
        used: 8_500,
        message: "Feira chegou a 85% do limite do mês: R$\u00a0425,00 de R$\u00a0500,00.",
      },
    ]);
  });

  it("o saldo negativo vem antes dos limites", async () => {
    const { user, entry, category, limits } = await person("tudo", 10_000);
    const market = await category("Feira");
    await limits([{ categoryId: market, amount: 10_000 }]);
    await entry({ kind: "expense", amount: 15_000, date: today, categoryId: market });

    const kinds = (await user.get("/v1/alerts")).body.items.map((i: { kind: string }) => i.kind);
    expect(kinds).toEqual(["negative_balance", "budget_exceeded"]);
  });
});

describe("conta fora do normal (RF-IDE-19)", () => {
  /** Conta todo dia 1º, com os meses anteriores já lançados (o primeiro da lista é o mês passado). */
  async function bill(
    who: Awaited<ReturnType<typeof person>>,
    history: number[],
    extra: Record<string, unknown> = {},
    paid = true,
  ) {
    const created = await who.user.post("/v1/recurrences").send({
      kind: "expense",
      amount: 20_000,
      accountId: who.accountId,
      description: "Luz",
      frequency: "monthly",
      startDate: firstOfMonth(today),
      ...extra,
    });
    expect(created.status).toBe(201);
    const recurrenceId = created.body.id as string;
    const current = await t.prisma.entry.findFirstOrThrow({
      where: { recurrenceId, occurrenceDate: civilDateToDb(firstOfMonth(today)) },
    });
    for (const [index, amount] of history.entries()) {
      const date = civilDateToDb(addMonthsCivil(firstOfMonth(today), -(index + 1)));
      await t.prisma.entry.create({
        data: {
          spaceId: current.spaceId,
          kind: "expense",
          date,
          description: "Luz",
          paid,
          recurrenceId,
          occurrenceDate: date,
          movements: {
            create: { accountId: who.accountId, amount: BigInt(-amount), cashDate: date },
          },
        },
      });
    }
    const change = async (body: Record<string, unknown>) => {
      const res = await who.user
        .patch(`/v1/entries/${current.id}`)
        .send({ version: current.version, ...body });
      expect(res.status).toBe(200);
    };
    const alerts = async () => {
      const items = (await who.user.get("/v1/alerts")).body.items as { kind: string }[];
      return items.filter((item) => item.kind === "unusual_bill");
    };
    return { recurrenceId, entryId: current.id, change, alerts };
  }

  it("avisa com a média e quanto passou, só depois de a pessoa informar o valor", async () => {
    const light = await bill(await person("luz", 1_000_000), [18_000, 20_000, 22_000]);
    expect(await light.alerts()).toEqual([]);

    await light.change({ amount: 29_000 });
    expect(await light.alerts()).toEqual([
      {
        kind: "unusual_bill",
        level: "warning",
        entryId: light.entryId,
        recurrenceId: light.recurrenceId,
        name: "Luz",
        amount: 29_000,
        average: 20_000,
        above: 4_500,
        message:
          "Luz veio 45% acima do normal: R$\u00a0290,00. A média das últimas 3 contas é R$\u00a0200,00.",
      },
    ]);
  });

  it("o valor gerado e ainda não conferido não avisa, mesmo alto", async () => {
    const light = await bill(await person("palpite", 1_000_000), [10_000, 10_000, 10_000]);
    expect(await light.alerts()).toEqual([]);
    await light.change({ paid: true });
    expect(await light.alerts()).toHaveLength(1);
  });

  it("não avisa com poucas contas pagas no histórico", async () => {
    const short = await bill(await person("comeco", 1_000_000), [10_000, 10_000]);
    await short.change({ amount: 90_000 });
    expect(await short.alerts()).toEqual([]);

    const unpaid = await bill(
      await person("sem-pagar", 1_000_000),
      [10_000, 10_000, 10_000],
      {},
      false,
    );
    await unpaid.change({ amount: 90_000 });
    expect(await unpaid.alerts()).toEqual([]);
  });

  it("só olha os 6 meses anteriores", async () => {
    // A 7ª conta, bem mais alta, puxaria a média para cima e esconderia o aviso.
    const light = await bill(
      await person("antiga", 1_000_000),
      [10_000, 10_000, 10_000, 10_000, 10_000, 10_000, 100_000],
    );
    await light.change({ amount: 15_000 });
    expect(await light.alerts()).toMatchObject([{ average: 10_000, above: 5_000 }]);
  });

  it("conta que não é de todo mês fica de fora", async () => {
    const car = await bill(await person("bimestral", 1_000_000), [10_000, 10_000, 10_000], {
      interval: 2,
    });
    await car.change({ amount: 90_000 });
    expect(await car.alerts()).toEqual([]);
  });

  it("não mostra a conta de outra pessoa", async () => {
    const light = await bill(await person("dona", 1_000_000), [10_000, 10_000, 10_000]);
    await light.change({ amount: 90_000 });
    const other = await person("outra", 1_000_000);
    expect((await other.user.get("/v1/alerts")).body.items).toEqual([]);
  });
});
