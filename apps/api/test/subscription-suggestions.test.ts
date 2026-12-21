import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDaysCivil, addMonthsCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Possíveis assinaturas nos lançamentos importados (M3-28, RF-ASS-02): a lista, "é assinatura" e "não é".
// "Outro usuário não acessa" fica no ownership.test.ts.

let t: TestApp;
const today = todayInSaoPaulo();
const day = (offset: number) => addDaysCivil(today, offset);
const br = (date: string) => date.split("-").reverse().join("/");

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

type Suggestion = {
  key: string;
  description: string;
  amount: number;
  frequency: string;
  accountId: string;
  categoryId: string | null;
  charges: number;
  lastDate: string;
  nextDate: string;
  recurrenceId: string | null;
};

async function setup(label: string) {
  const user = await t.signIn(label);
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Banco", openingBalance: 300_000, openingDate: "2026-01-01" });
  expect(account.status).toBe(201);
  return { user, accountId: account.body.id as string };
}

/** Importa e confirma um extrato CSV com as linhas `[data, descrição, valor em reais]`. */
async function importLines(user: TestUser, accountId: string, lines: [string, string, string][]) {
  const csv = ["Data;Descrição;Valor", ...lines.map(([d, desc, v]) => `${br(d)};${desc};${v}`)];
  const preview = await user
    .post("/v1/imports")
    .field("accountId", accountId)
    .field("dateColumn", "0")
    .field("descriptionColumn", "1")
    .field("amountColumn", "2")
    .attach("file", Buffer.from(`${csv.join("\n")}\n`), "extrato.csv");
  expect(preview.status).toBe(201);
  const confirm = await user
    .post(`/v1/imports/${preview.body.id as string}/confirm`)
    .send({ version: 1 });
  expect(confirm.status).toBe(200);
}

const suggestions = async (user: TestUser) => {
  const res = await user.get("/v1/recurrences/subscriptions/suggestions");
  expect(res.status).toBe(200);
  return res.body.items as Suggestion[];
};

/** Extrato com um streaming todo mês e o mercado várias vezes no mês. */
async function withStatement(label: string) {
  const { user, accountId } = await setup(label);
  await importLines(user, accountId, [
    [day(-40), "PAG*Streaming Bom 0001", "-39,90"],
    [day(-35), "Mercado", "-120,00"],
    [day(-20), "Mercado", "-120,00"],
    [day(-10), "PAG*Streaming Bom 0002", "-44,90"],
    [day(-5), "Mercado", "-120,00"],
  ]);
  return { user, accountId };
}

describe("possíveis assinaturas", () => {
  it("aponta o que se repete todo mês nos lançamentos importados", async () => {
    const { user, accountId } = await withStatement("lista");
    expect(await suggestions(user)).toEqual([
      {
        key: "pag streaming bom",
        description: "PAG*Streaming Bom 0002",
        amount: 4_490,
        frequency: "monthly",
        accountId,
        categoryId: null,
        charges: 2,
        lastDate: day(-10),
        nextDate: addMonthsCivil(day(-10), 1),
        recurrenceId: null,
      },
    ]);
  });

  it("lançamento feito à mão não conta: só o que veio do extrato", async () => {
    const { user, accountId } = await setup("manual");
    for (const date of [day(-40), day(-10)]) {
      const res = await user
        .post("/v1/entries")
        .send({ kind: "expense", amount: 9_990, date, accountId, description: "Academia" });
      expect(res.status).toBe(201);
    }
    expect(await suggestions(user)).toEqual([]);
  });

  it("lançamento importado que foi para a lixeira não conta", async () => {
    const { user } = await withStatement("lixeira");
    const entry = await t.prisma.entry.findFirstOrThrow({
      where: { description: "PAG*Streaming Bom 0002", importedItem: { isNot: null } },
      orderBy: { createdAt: "desc" },
    });
    expect((await user.del(`/v1/entries/${entry.id}`)).status).toBe(204);
    expect(await suggestions(user)).toEqual([]);
  });

  it("leva a categoria da cobrança mais recente", async () => {
    const { user, accountId } = await setup("categoria");
    const category = await user
      .post("/v1/categories")
      .send({ name: "Serviços online", kind: "expense" });
    expect(category.status).toBe(201);
    const rule = await user
      .post("/v1/category-rules")
      .send({ pattern: "Streaming", categoryId: category.body.id });
    expect(rule.status).toBe(201);
    await importLines(user, accountId, [
      [day(-40), "Streaming Bom", "-39,90"],
      [day(-10), "Streaming Bom", "-39,90"],
    ]);
    expect((await suggestions(user))[0]!.categoryId).toBe(category.body.id);
  });
});

describe("é assinatura", () => {
  it("vira uma conta recorrente marcada a partir da próxima data, e sai da lista", async () => {
    const { user, accountId } = await withStatement("aceita");
    const imported = await t.prisma.entry.count({
      where: {
        spaceId: (await t.prisma.account.findUniqueOrThrow({ where: { id: accountId } })).spaceId,
      },
    });
    const [suggestion] = await suggestions(user);

    const res = await user
      .post("/v1/recurrences/subscriptions/suggestions/accept")
      .send({ key: suggestion!.key });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      kind: "expense",
      amount: 4_490,
      accountId,
      description: "PAG*Streaming Bom 0002",
      isSubscription: true,
      frequency: "monthly",
      interval: 1,
      startDate: suggestion!.nextDate,
      nextOccurrence: suggestion!.nextDate,
    });

    const subscriptions = await user.get("/v1/recurrences/subscriptions");
    expect(subscriptions.body.items.map((s: { id: string }) => s.id)).toEqual([res.body.id]);
    expect(await suggestions(user)).toEqual([]);
    // As cobranças que já entraram ficam como estão; só chegam os lançamentos da recorrência nova.
    const generated = await t.prisma.entry.count({
      where: { recurrenceId: res.body.id as string },
    });
    const now = await t.prisma.entry.count({
      where: {
        spaceId: (await t.prisma.account.findUniqueOrThrow({ where: { id: accountId } })).spaceId,
      },
    });
    expect(now).toBe(imported + generated);
    const first = await t.prisma.entry.findFirst({
      where: { recurrenceId: res.body.id as string },
      orderBy: { date: "asc" },
    });
    expect(first === null || first.date.toISOString().slice(0, 10) >= today).toBe(true);

    const again = await user
      .post("/v1/recurrences/subscriptions/suggestions/accept")
      .send({ key: suggestion!.key });
    expect(again.status).toBe(404);
    expect(again.body.code).toBe("suggestion_not_found");
  });

  it("com a mesma chave de idempotência, cria uma conta recorrente só", async () => {
    const { user } = await withStatement("idempotente");
    const send = () =>
      user
        .post("/v1/recurrences/subscriptions/suggestions/accept")
        .set("Idempotency-Key", "aceita-streaming-1")
        .send({ key: "pag streaming bom" });
    const first = await send();
    const second = await send();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body.id).toBe(first.body.id);
    expect((await user.get("/v1/recurrences")).body.items).toHaveLength(1);
  });

  it("conta recorrente com a mesma descrição e sem a marca: só ganha a marca", async () => {
    const { user, accountId } = await withStatement("marca");
    const existing = await user.post("/v1/recurrences").send({
      kind: "expense",
      amount: 4_490,
      accountId,
      description: "Pag streaming bom",
      frequency: "monthly",
      startDate: day(5),
    });
    expect(existing.status).toBe(201);
    const [suggestion] = await suggestions(user);
    expect(suggestion!.recurrenceId).toBe(existing.body.id);

    const res = await user
      .post("/v1/recurrences/subscriptions/suggestions/accept")
      .send({ key: suggestion!.key });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: existing.body.id, isSubscription: true, version: 2 });
    expect((await user.get("/v1/recurrences")).body.items).toHaveLength(1);
    expect(await suggestions(user)).toEqual([]);
  });

  it("já é assinatura: não pergunta", async () => {
    const { user, accountId } = await withStatement("ja-marcada");
    const existing = await user.post("/v1/recurrences").send({
      kind: "expense",
      amount: 4_490,
      accountId,
      description: "PAG*Streaming Bom",
      frequency: "monthly",
      startDate: day(5),
      isSubscription: true,
    });
    expect(existing.status).toBe(201);
    expect(await suggestions(user)).toEqual([]);
  });

  it("chave fora do formato dá 400", async () => {
    const { user } = await setup("chave-ruim");
    for (const key of ["Streaming", "streaming 2", "", "a".repeat(61)]) {
      const res = await user.post("/v1/recurrences/subscriptions/suggestions/accept").send({ key });
      expect(res.status).toBe(400);
    }
    const extra = await user
      .post("/v1/recurrences/subscriptions/suggestions/dismiss")
      .send({ key: "streaming", amount: 1 });
    expect(extra.status).toBe(400);
  });
});

describe("não é assinatura", () => {
  it("sai da lista e não volta, nem com uma cobrança nova; repetir não dá erro", async () => {
    const { user, accountId } = await withStatement("recusa");
    const dismiss = () =>
      user
        .post("/v1/recurrences/subscriptions/suggestions/dismiss")
        .send({ key: "pag streaming bom" });
    expect((await dismiss()).status).toBe(204);
    expect(await suggestions(user)).toEqual([]);
    expect((await dismiss()).status).toBe(204);

    await importLines(user, accountId, [[day(0), "PAG*Streaming Bom 0003", "-44,90"]]);
    expect(await suggestions(user)).toEqual([]);
    expect((await user.get("/v1/recurrences")).body.items).toEqual([]);
    const accept = await user
      .post("/v1/recurrences/subscriptions/suggestions/accept")
      .send({ key: "pag streaming bom" });
    expect(accept.status).toBe(404);
  });
});
