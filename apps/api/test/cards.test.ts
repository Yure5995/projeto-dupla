import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Cartões (M2-08, RF-CAR-01). "Outro usuário não acessa" fica no ownership.test.ts.

interface CardView {
  id: string;
  name: string;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  archived: boolean;
  version: number;
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const create = async (user: TestUser, body: Record<string, unknown>) => {
  const res = await user.post("/v1/cards").send(body);
  expect(res.status).toBe(201);
  return res.body as CardView;
};

describe("cadastrar cartão com limite, fechamento e vencimento (RF-CAR-01)", () => {
  it("cria o cartão como conta do tipo cartão, com os dias e o limite em centavos", async () => {
    const ana = await t.signIn("ana");
    const card = await create(ana, {
      name: "  Nubank  ",
      creditLimit: 350_000,
      closingDay: 31,
      dueDay: 8,
    });
    expect(card).toEqual({
      id: expect.any(String),
      name: "Nubank",
      creditLimit: 350_000,
      closingDay: 31,
      dueDay: 8,
      archived: false,
      version: 1,
    });
    const account = await t.prisma.account.findUniqueOrThrow({
      where: { id: card.id },
      include: { card: true },
    });
    expect(account.kind).toBe("credit_card");
    expect(account.card).toMatchObject({ creditLimit: 350_000n, closingDay: 31, dueDay: 8 });
    expect((await ana.get("/v1/cards")).body.items).toEqual([card]);
  });

  it("não aparece na lista de contas nem no saldo total, e não aceita lançamento direto", async () => {
    const ana = await t.signIn("ana");
    const card = await create(ana, {
      name: "Só cartão",
      creditLimit: 0,
      closingDay: 1,
      dueDay: 10,
    });
    const accounts = await ana.get("/v1/accounts?includeArchived=true");
    expect(accounts.body.items.map((a: { id: string }) => a.id)).not.toContain(card.id);
    expect(accounts.body.total).toBe(0);
    const entry = await ana
      .post("/v1/entries")
      .send({ kind: "expense", amount: 1_000, date: "2026-12-01", accountId: card.id });
    expect(entry.status).toBeGreaterThanOrEqual(400);
  });

  it("recusa dia fora de 1 a 31, limite negativo e nome repetido com uma conta", async () => {
    const ana = await t.signIn("ana");
    for (const body of [
      { name: "A", creditLimit: 1, closingDay: 0, dueDay: 10 },
      { name: "A", creditLimit: 1, closingDay: 10, dueDay: 32 },
      { name: "A", creditLimit: -1, closingDay: 10, dueDay: 20 },
      { name: "", creditLimit: 1, closingDay: 10, dueDay: 20 },
    ]) {
      expect((await ana.post("/v1/cards").send(body)).status).toBe(400);
    }
    await ana.post("/v1/accounts").send({ kind: "checking", name: "Inter", openingBalance: 0 });
    const clash = await ana
      .post("/v1/cards")
      .send({ name: "inter", creditLimit: 1, closingDay: 10, dueDay: 20 });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe("name_taken");
  });
});

describe("editar e arquivar cartão", () => {
  it("muda limite e dias, sobe a versão e recusa versão antiga", async () => {
    const ana = await t.signIn("ana");
    const card = await create(ana, {
      name: "Visa",
      creditLimit: 100_000,
      closingDay: 5,
      dueDay: 15,
    });
    const updated = await ana
      .patch(`/v1/cards/${card.id}`)
      .send({ version: 1, creditLimit: 150_000, closingDay: 28, dueDay: 30 });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      creditLimit: 150_000,
      closingDay: 28,
      dueDay: 30,
      version: 2,
    });
    const stale = await ana.patch(`/v1/cards/${card.id}`).send({ version: 1, name: "Outro" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
  });

  it("arquivado sai da lista, volta com includeArchived e pode ser desarquivado", async () => {
    const ana = await t.signIn("ana");
    const card = await create(ana, {
      name: "Antigo",
      creditLimit: 1_000,
      closingDay: 3,
      dueDay: 13,
    });
    await ana.patch(`/v1/cards/${card.id}`).send({ version: 1, archived: true });
    expect((await ana.get("/v1/cards")).body.items).toEqual([]);
    const all = await ana.get("/v1/cards?includeArchived=true");
    expect(all.body.items).toEqual([expect.objectContaining({ id: card.id, archived: true })]);
    const back = await ana.patch(`/v1/cards/${card.id}`).send({ version: 2, archived: false });
    expect(back.body).toMatchObject({ archived: false, version: 3 });
  });

  it("não edita uma conta comum pela rota de cartões", async () => {
    const ana = await t.signIn("ana");
    const account = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Corrente", openingBalance: 0 });
    const attempt = await ana
      .patch(`/v1/cards/${account.body.id}`)
      .send({ version: 1, creditLimit: 1 });
    expect(attempt.status).toBe(404);
  });
});
