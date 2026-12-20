import { balances } from "@rumo/motor";
import { entrySchema } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { civilDateToDb, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Contas (M2-03, RF-CTA-01, 02, 05). "Outro usuário não acessa" fica no ownership.test.ts.

interface Account {
  id: string;
  kind: string;
  name: string;
  balance: number;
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

const list = async (user: TestUser, includeArchived = false) => {
  const res = await user.get(`/v1/accounts${includeArchived ? "?includeArchived=true" : ""}`);
  expect(res.status).toBe(200);
  return res.body as { items: Account[]; total: number };
};

const create = async (user: TestUser, body: Record<string, unknown>) => {
  const res = await user.post("/v1/accounts").send(body);
  expect(res.status).toBe(201);
  return res.body as Account;
};

/** Lançamento direto no banco (a rota de lançamentos é o M2-04), com um movimento na conta. */
async function movement(
  user: TestUser,
  accountId: string,
  amount: bigint,
  options: { paid?: boolean; deleted?: boolean } = {},
) {
  const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
  const date = civilDateToDb("2026-12-01");
  await t.prisma.entry.create({
    data: {
      spaceId: member.spaceId,
      kind: amount < 0n ? "expense" : "income",
      date,
      paid: options.paid ?? true,
      deletedAt: options.deleted ? new Date() : null,
      movements: { create: { accountId, amount, cashDate: date } },
    },
  });
}

describe("data de hoje em São Paulo (RNF-DAD-05)", () => {
  it("às 23h de São Paulo ainda é o mesmo dia, mesmo já sendo o dia seguinte em UTC", () => {
    expect(todayInSaoPaulo(new Date("2026-12-16T02:00:00Z"))).toBe("2026-12-15");
    expect(todayInSaoPaulo(new Date("2026-12-16T03:00:00Z"))).toBe("2026-12-16");
  });
});

describe("cadastrar contas com saldo inicial (RF-CTA-01)", () => {
  it("preserva a resposta de sucesso quando a métrica falha", async () => {
    const user = await t.signIn("ana");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    track.mockRejectedValueOnce(new Error("Métrica indisponível"));
    try {
      const account = await create(user, { kind: "checking", name: "Conta", openingBalance: 0 });
      expect((await list(user)).items.some(({ id }) => id === account.id)).toBe(true);
    } finally {
      track.mockRestore();
    }
  });

  it("cria os quatro tipos; o saldo inicial vira um lançamento de abertura com um movimento", async () => {
    const ana = await t.signIn("ana");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    const nubank = await create(ana, {
      kind: "checking",
      name: "  Nubank  ",
      openingBalance: 150_075,
      openingDate: "2026-12-01",
    });
    expect(nubank).toMatchObject({
      kind: "checking",
      name: "Nubank",
      balance: 150_075,
      archived: false,
      version: 1,
    });
    await create(ana, { kind: "savings", name: "Poupança", openingBalance: 0 });
    await create(ana, { kind: "cash", name: "Carteira", openingBalance: 5_000 });
    await create(ana, { kind: "digital_wallet", name: "PicPay", openingBalance: -1_234 });

    const { items } = await list(ana);
    expect(items.map((a) => [a.name, a.balance])).toEqual([
      ["Nubank", 150_075],
      ["Poupança", 0],
      ["Carteira", 5_000],
      ["PicPay", -1_234],
    ]);

    const opening = await t.prisma.entry.findMany({
      where: { kind: "opening", movements: { some: { accountId: nubank.id } } },
      include: { movements: true },
    });
    expect(opening).toHaveLength(1);
    expect(opening[0]!.date.toISOString().slice(0, 10)).toBe("2026-12-01");
    expect(opening[0]!.movements.map((m) => m.amount)).toEqual([150_075n]);

    // Evento de uso sem dado de quem fez; só a primeira conta marca isFirst.
    const events = track.mock.calls.filter(([name]) => name === "account_created");
    track.mockRestore();
    expect(events.map(([, properties]) => properties)).toEqual([
      { kind: "checking", isFirst: true, hasOpeningBalance: true },
      { kind: "savings", isFirst: false, hasOpeningBalance: false },
      { kind: "cash", isFirst: false, hasOpeningBalance: true },
      { kind: "digital_wallet", isFirst: false, hasOpeningBalance: true },
    ]);

    // Saldo inicial zero não cria lançamento (movimento nunca é zero).
    const poupanca = items.find((a) => a.name === "Poupança")!;
    expect(await t.prisma.movement.count({ where: { accountId: poupanca.id } })).toBe(0);
  });

  it("sem data, o saldo inicial vale hoje em São Paulo; data no futuro é recusada", async () => {
    const ana = await t.signIn("ana");
    const today = await create(ana, { kind: "cash", name: "Cofrinho", openingBalance: 100 });
    const movement = await t.prisma.movement.findFirstOrThrow({ where: { accountId: today.id } });
    expect(movement.cashDate.toISOString().slice(0, 10)).toBe(todayInSaoPaulo());

    const future = await ana
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Futuro", openingBalance: 100, openingDate: "2999-01-01" });
    expect(future.status).toBe(400);
    expect(future.body.code).toBe("opening_date_in_future");
  });

  it("recusa cartão (é do M2-08), centavos quebrados e nome repetido", async () => {
    const ana = await t.signIn("ana");
    const card = await ana
      .post("/v1/accounts")
      .send({ kind: "credit_card", name: "Cartão", openingBalance: 0 });
    expect(card.body.code).toBe("validation_failed");
    const fraction = await ana
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Quebrado", openingBalance: 10.5 });
    expect(fraction.body.code).toBe("validation_failed");

    await create(ana, { kind: "checking", name: "Inter", openingBalance: 0 });
    const repeated = await ana
      .post("/v1/accounts")
      .send({ kind: "savings", name: "inter", openingBalance: 0 });
    expect(repeated.status).toBe(409);
    expect(repeated.body.code).toBe("name_taken");
  });
});

describe("saldo de cada conta e total (RF-CTA-02, RNF-DAD-03)", () => {
  it("é a soma dos movimentos pagos; a pagar e lixeira não entram", async () => {
    const ana = await t.signIn("ana");
    const main = await create(ana, { kind: "checking", name: "Banco", openingBalance: 100_000 });
    const wallet = await create(ana, { kind: "cash", name: "Dinheiro", openingBalance: 2_000 });

    await movement(ana, main.id, -30_000n);
    await movement(ana, main.id, 5_050n);
    await movement(ana, main.id, -99_999n, { paid: false });
    await movement(ana, main.id, -77_777n, { deleted: true });
    // Transferência: dois movimentos que somam zero, o total não muda.
    await movement(ana, main.id, -10_000n);
    await movement(ana, wallet.id, 10_000n);

    const { items, total } = await list(ana);
    expect(items.find((a) => a.id === main.id)!.balance).toBe(65_050);
    expect(items.find((a) => a.id === wallet.id)!.balance).toBe(12_000);
    expect(total).toBe(77_050);
  });

  it("centavos grandes não perdem precisão", async () => {
    const ana = await t.signIn("ana");
    const big = await create(ana, {
      kind: "savings",
      name: "Grande",
      openingBalance: 999_999_999_999,
    });
    await movement(ana, big.id, 999_999_999_999n);
    const { total } = await list(ana);
    expect(total).toBe(1_999_999_999_998);
  });
});

describe("arquivar sem perder o histórico (RF-CTA-05)", () => {
  it("arquivada sai da lista e do total, mas o histórico fica e ela volta ao desarquivar", async () => {
    const ana = await t.signIn("ana");
    const old = await create(ana, {
      kind: "checking",
      name: "Banco antigo",
      openingBalance: 3_000,
    });
    await create(ana, { kind: "cash", name: "Carteira", openingBalance: 1_000 });

    const archived = await ana
      .patch(`/v1/accounts/${old.id}`)
      .send({ version: old.version, archived: true });
    expect(archived.status).toBe(200);
    expect(archived.body).toMatchObject({ archived: true, balance: 3_000, version: 2 });

    const active = await list(ana);
    expect(active.items.map((a) => a.name)).toEqual(["Carteira"]);
    expect(active.total).toBe(1_000);

    const all = await list(ana, true);
    expect(all.items.map((a) => [a.name, a.archived])).toEqual([
      ["Banco antigo", true],
      ["Carteira", false],
    ]);
    expect(all.total).toBe(1_000);
    expect(await t.prisma.movement.count({ where: { accountId: old.id } })).toBe(1);

    // O nome da arquivada fica livre para uma conta nova...
    await create(ana, { kind: "checking", name: "Banco antigo", openingBalance: 0 });
    // ...e por isso desarquivar com o nome repetido é recusado até renomear.
    const clash = await ana.patch(`/v1/accounts/${old.id}`).send({ version: 2, archived: false });
    expect(clash.body.code).toBe("name_taken");
    const back = await ana
      .patch(`/v1/accounts/${old.id}`)
      .send({ version: 2, archived: false, name: "Banco antigo 2" });
    expect(back.body).toMatchObject({ archived: false, name: "Banco antigo 2", version: 3 });
  });

  it("versão antiga recebe 409 e não sobrescreve (RNF-DAD-09); id que não existe dá 404", async () => {
    const ana = await t.signIn("ana");
    const acc = await create(ana, { kind: "cash", name: "Bolso", openingBalance: 0 });
    expect(
      (await ana.patch(`/v1/accounts/${acc.id}`).send({ version: 1, name: "Bolso 1" })).status,
    ).toBe(200);
    const stale = await ana.patch(`/v1/accounts/${acc.id}`).send({ version: 1, name: "Bolso 2" });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    expect((await list(ana)).items[0]!.name).toBe("Bolso 1");

    const missing = await ana
      .patch("/v1/accounts/0190f0f0-0000-7000-8000-000000000000")
      .send({ version: 1, name: "X" });
    expect(missing.status).toBe(404);
  });
});

describe("saldo do banco igual ao do motor (DECISOES, M2-03)", () => {
  it("a soma feita no banco bate com o balances() do motor nos mesmos lançamentos", async () => {
    const ana = await t.signIn("ana");
    const banco = await create(ana, {
      kind: "checking",
      name: "Banco",
      openingBalance: 100_000,
      openingDate: "2026-11-01",
    });
    const poupanca = await create(ana, { kind: "savings", name: "Poupança", openingBalance: 0 });
    const carteira = await create(ana, {
      kind: "cash",
      name: "Carteira",
      openingBalance: 3_333,
      openingDate: "2026-11-01",
    });
    const send = async (url: string, body: Record<string, unknown>) => {
      const res = await ana.post(url).send(body);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      return res.body as { id: string };
    };
    const entry = (body: Record<string, unknown>) =>
      send("/v1/entries", { date: "2026-12-02", accountId: banco.id, ...body });

    await entry({ kind: "expense", amount: 12_345 });
    await entry({ kind: "income", amount: 500_000, paid: false, dueOn: "2026-12-20" });
    await entry({ kind: "income", amount: 7_001, accountId: carteira.id });
    const apagado = await entry({ kind: "expense", amount: 99_999 });
    expect((await ana.del(`/v1/entries/${apagado.id}`)).status).toBe(204);
    await send("/v1/transfers", {
      fromAccountId: banco.id,
      toAccountId: poupanca.id,
      amount: 25_000,
      date: "2026-12-03",
    });
    await send(`/v1/accounts/${carteira.id}/adjustments`, { balance: 10_000 });

    // O motor recebe os lançamentos fora da lixeira (a lixeira fica de fora do saldo, RNF-DAD-03).
    const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: ana.id } });
    const rows = await t.prisma.entry.findMany({
      where: { spaceId: member.spaceId, deletedAt: null },
      include: { movements: true },
    });
    const entries = rows.map((row) =>
      entrySchema.parse({
        kind: row.kind,
        date: row.date.toISOString().slice(0, 10),
        paid: row.paid,
        movements: row.movements.map((m) => ({ accountId: m.accountId, amount: Number(m.amount) })),
      }),
    );
    const ids = [banco.id, poupanca.id, carteira.id];
    const motor = balances(entries, { accountIds: ids });

    const api = await list(ana);
    expect(Object.fromEntries(api.items.map((a) => [a.id, a.balance]))).toEqual(motor.byAccount);
    expect(api.total).toBe(motor.total);
    // Confere à mão que os casos difíceis entraram: a pagar e lixeira fora, ajuste e transferência dentro.
    expect(motor.byAccount[banco.id]).toBe(100_000 - 12_345 - 25_000);
    expect(motor.byAccount[poupanca.id]).toBe(25_000);
    expect(motor.byAccount[carteira.id]).toBe(10_000);
  });
});
