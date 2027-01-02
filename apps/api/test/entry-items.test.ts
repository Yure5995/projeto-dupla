import { MAX_ENTRY_ITEMS } from "@rumo/tipos";
import type { EntryItemView, EntryStoreView } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MAX_STORES_PER_SPACE } from "../src/entries/entries.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Loja e itens na compra (#441). "Outro usuário não acessa" fica no ownership.test.ts.

interface Entry {
  id: string;
  amount: number;
  store: EntryStoreView | null;
  items: EntryItemView[];
  version: number;
}

const rice = { name: "Arroz 5kg", quantityMilli: 2_000, unitPrice: 2_790 };
const cheese = { name: "Queijo prato", quantityMilli: 532, unitPrice: 5_490 };

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function setup() {
  const user = await t.signIn("ana");
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Banco", openingBalance: 100_000, openingDate: "2026-11-01" });
  expect(account.status).toBe(201);
  const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
  return { user, spaceId, accountId: account.body.id as string };
}

const send = (user: TestUser, accountId: string, body: Record<string, unknown>) =>
  user
    .post("/v1/entries")
    .send({ kind: "expense", date: "2026-12-05", amount: 8_000, accountId, ...body });

const newEntry = async (user: TestUser, accountId: string, body: Record<string, unknown>) => {
  const res = await send(user, accountId, body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Entry;
};

const read = async (user: TestUser, id: string) =>
  (await user.get(`/v1/entries/${id}`)).body as Entry;

describe("loja e itens na compra (#441)", () => {
  it("sem loja e sem itens, o lançamento continua como antes", async () => {
    const { user, spaceId, accountId } = await setup();
    const entry = await newEntry(user, accountId, {});
    expect(entry).toMatchObject({ amount: 8_000, store: null, items: [] });
    expect(await t.prisma.store.count({ where: { spaceId } })).toBe(0);
    const log = await t.prisma.auditLog.findFirstOrThrow({ where: { entityId: entry.id } });
    expect(log.changes).not.toHaveProperty("store");
    expect(log.changes).not.toHaveProperty("items");
  });

  it("guarda a loja e os itens na ordem; a soma pode ser diferente do valor", async () => {
    const { user, accountId } = await setup();
    const entry = await newEntry(user, accountId, {
      storeName: "  Mercado   Bom ",
      items: [rice, cheese, rice],
    });
    // 55,80 + 29,21 + 55,80 não dá 80,00, e quem vale é o valor do lançamento.
    expect(entry).toMatchObject({
      amount: 8_000,
      store: { name: "Mercado Bom" },
      items: [rice, cheese, rice],
    });
    expect(await read(user, entry.id)).toEqual(entry);
    const list = (await user.get("/v1/entries")).body.items as Entry[];
    expect(list.find((x) => x.id === entry.id)).toEqual(entry);
    const accounts = (await user.get("/v1/accounts")).body.items as { balance: number }[];
    expect(accounts[0]!.balance).toBe(92_000);
  });

  it("a mesma loja com outra letra, acento ou espaço não vira outra", async () => {
    const { user, spaceId, accountId } = await setup();
    const first = await newEntry(user, accountId, { storeName: "Pão Bom" });
    const again = await newEntry(user, accountId, { storeName: " PAO  bom" });
    expect(again.store).toEqual(first.store);
    expect(again.store!.name).toBe("Pão Bom");
    expect(await t.prisma.store.count({ where: { spaceId } })).toBe(1);
  });

  it("duas compras ao mesmo tempo na mesma loja nova criam uma loja só", async () => {
    const { user, spaceId, accountId } = await setup();
    const both = await Promise.all(
      ["Feira", "feira"].map((storeName) => newEntry(user, accountId, { storeName })),
    );
    expect(both[0]!.store!.id).toBe(both[1]!.store!.id);
    expect(await t.prisma.store.count({ where: { spaceId } })).toBe(1);
  });

  it("editar troca a loja e a lista inteira; vazio tira; o resto não muda", async () => {
    const { user, accountId } = await setup();
    const entry = await newEntry(user, accountId, { storeName: "Mercado A", items: [rice] });
    const patch = async (body: Record<string, unknown>, version: number) => {
      const res = await user.patch(`/v1/entries/${entry.id}`).send({ version, ...body });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body as Entry;
    };
    // Mudar só o valor não mexe na loja nem nos itens.
    const amount = await patch({ amount: 9_000 }, 1);
    expect(amount).toMatchObject({ amount: 9_000, store: entry.store, items: [rice] });
    const changed = await patch({ storeName: "Mercado B", items: [cheese, rice] }, 2);
    expect(changed).toMatchObject({ store: { name: "Mercado B" }, items: [cheese, rice] });
    const cleared = await patch({ storeName: null, items: [] }, 3);
    expect(cleared).toMatchObject({ amount: 9_000, store: null, items: [] });

    const logs = await t.prisma.auditLog.findMany({
      where: { entityId: entry.id },
      orderBy: { createdAt: "asc" },
    });
    expect(logs.map((log) => log.changes)).toMatchObject([
      { store: [null, "Mercado A"], items: [null, [rice]] },
      { amount: [8_000, 9_000] },
      { store: ["Mercado A", "Mercado B"], items: [[rice], [cheese, rice]] },
      { store: ["Mercado B", null], items: [[cheese, rice], []] },
    ]);
    expect(logs[1]!.changes).not.toHaveProperty("items");
  });

  it("versão velha não troca os itens", async () => {
    const { user, accountId } = await setup();
    const entry = await newEntry(user, accountId, { items: [rice] });
    await user.patch(`/v1/entries/${entry.id}`).send({ version: 1, amount: 1 });
    const late = await user.patch(`/v1/entries/${entry.id}`).send({ version: 1, items: [cheese] });
    expect(late.status).toBe(409);
    expect((await read(user, entry.id)).items).toEqual([rice]);
  });

  it("os itens e a loja vão para a lixeira e voltam com o lançamento", async () => {
    const { user, accountId } = await setup();
    const entry = await newEntry(user, accountId, { storeName: "Mercado", items: [rice, cheese] });
    expect((await user.del(`/v1/entries/${entry.id}`)).status).toBe(204);
    const trash = (await user.get("/v1/entries?trash=true")).body.items as Entry[];
    expect(trash[0]).toMatchObject({ id: entry.id, store: entry.store, items: entry.items });
    const restored = await user.post(`/v1/entries/${entry.id}/restore`);
    expect(restored.body).toMatchObject({ store: entry.store, items: entry.items });
  });

  it("apagar a loja mantém a compra e os itens", async () => {
    const { user, accountId } = await setup();
    const entry = await newEntry(user, accountId, { storeName: "Fechou", items: [rice] });
    await t.prisma.store.delete({ where: { id: entry.store!.id } });
    expect(await read(user, entry.id)).toMatchObject({ amount: 8_000, store: null, items: [rice] });
  });

  it("em entrada de dinheiro, recusa loja e itens", async () => {
    const { user, spaceId, accountId } = await setup();
    for (const extra of [{ storeName: "Mercado" }, { items: [rice] }]) {
      const res = await send(user, accountId, { kind: "income", ...extra });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("purchase_only_expense");
    }
    const income = await newEntry(user, accountId, { kind: "income", items: [] });
    const edit = await user
      .patch(`/v1/entries/${income.id}`)
      .send({ version: 1, storeName: "Mercado" });
    expect(edit.body.code).toBe("purchase_only_expense");
    expect(await t.prisma.store.count({ where: { spaceId } })).toBe(0);
  });

  it("recusa item errado e item demais, sem guardar nada", async () => {
    const { user, spaceId, accountId } = await setup();
    for (const extra of [
      { storeName: "   " },
      { items: [{ ...rice, name: " " }] },
      { items: [{ ...rice, quantityMilli: 0 }] },
      { items: [{ ...rice, quantityMilli: 0.5 }] },
      { items: [{ ...rice, unitPrice: -1 }] },
      { items: Array(MAX_ENTRY_ITEMS + 1).fill(rice) },
    ])
      expect((await send(user, accountId, extra)).status, JSON.stringify(extra)).toBe(400);
    expect(await t.prisma.entry.count({ where: { spaceId, kind: "expense" } })).toBe(0);
    expect(await t.prisma.store.count({ where: { spaceId } })).toBe(0);
  });

  it("no limite de lojas, usa as que já existem e recusa uma nova", async () => {
    const { user, spaceId, accountId } = await setup();
    await t.prisma.store.createMany({
      data: Array.from({ length: MAX_STORES_PER_SPACE }, (_, i) => ({
        spaceId,
        name: `Loja ${i}`,
        nameKey: `loja ${i}`,
      })),
    });
    await newEntry(user, accountId, { storeName: "LOJA 7" });
    const res = await send(user, accountId, { storeName: "Mais uma" });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe("too_many_stores");
  });
});
