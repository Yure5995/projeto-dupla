import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Transferência entre contas (RF-CTA-03) e ajuste de saldo (RF-CTA-04), M2-06. "Outro usuário não
// acessa" fica no ownership.test.ts.

interface Entry {
  id: string;
  kind: string;
  date: string;
  amount: number;
  accountId: string;
  toAccountId: string | null;
  movements: { accountId: string; amount: number }[];
  categoryId: string | null;
  description: string | null;
  notes: string | null;
  deleted: boolean;
  version: number;
}

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

/** Pessoa nova com conta corrente (R$ 1.000,00) e poupança (R$ 200,00). */
async function setup() {
  const user = await t.signIn("ana");
  const open = async (kind: string, name: string, openingBalance: number) => {
    const res = await user
      .post("/v1/accounts")
      .send({ kind, name, openingBalance, openingDate: "2026-11-01" });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  return {
    user,
    checking: await open("checking", "Banco", 100_000),
    savings: await open("savings", "Poupança", 20_000),
  };
}

const balances = async (user: TestUser) => {
  const res = await user.get("/v1/accounts?includeArchived=true");
  return {
    total: res.body.total as number,
    byId: Object.fromEntries(
      (res.body.items as { id: string; balance: number }[]).map((a) => [a.id, a.balance]),
    ),
  };
};

describe("transferência entre contas (RF-CTA-03)", () => {
  it("sai de uma conta e entra na outra; o total não muda e não vira gasto nem entrada", async () => {
    const { user, checking, savings } = await setup();
    const res = await user.post("/v1/transfers").send({
      fromAccountId: checking,
      toAccountId: savings,
      amount: 30_000,
      date: "2026-12-05",
      description: "Guardar para a viagem",
      notes: "metade do 13º",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      kind: "transfer",
      amount: 30_000,
      date: "2026-12-05",
      accountId: checking,
      toAccountId: savings,
      categoryId: null,
      description: "Guardar para a viagem",
      notes: "metade do 13º",
      version: 1,
    });
    const movements = (res.body as Entry).movements;
    expect(movements).toHaveLength(2);
    expect(movements).toEqual(
      expect.arrayContaining([
        { accountId: checking, amount: -30_000 },
        { accountId: savings, amount: 30_000 },
      ]),
    );
    expect(movements.reduce((sum, m) => sum + m.amount, 0)).toBe(0);

    const after = await balances(user);
    expect(after.byId[checking]).toBe(70_000);
    expect(after.byId[savings]).toBe(50_000);
    expect(after.total).toBe(120_000);

    // Sem linha de categoria: relatórios de gasto e entrada não contam a transferência.
    expect(await t.prisma.entryCategory.count({ where: { entryId: res.body.id } })).toBe(0);

    // Aparece no extrato das duas contas.
    for (const account of [checking, savings]) {
      const list = await user.get(`/v1/entries?accountId=${account}`);
      expect(list.body.items.map((e: Entry) => e.id)).toContain(res.body.id);
    }
  });

  it("recusa mesma conta, cartão, conta arquivada e valor zero", async () => {
    const { user, checking, savings } = await setup();
    const base = {
      fromAccountId: checking,
      toAccountId: savings,
      amount: 1_000,
      date: "2026-12-01",
    };

    const same = await user.post("/v1/transfers").send({ ...base, toAccountId: checking });
    expect(same.body.code).toBe("same_account");

    const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
    const card = await t.prisma.account.create({
      data: { spaceId: member.spaceId, kind: "credit_card", name: "Cartão" },
    });
    const toCard = await user.post("/v1/transfers").send({ ...base, toAccountId: card.id });
    expect(toCard.body.code).toBe("card_needs_invoice");

    await user.patch(`/v1/accounts/${savings}`).send({ version: 1, archived: true });
    const archived = await user.post("/v1/transfers").send(base);
    expect(archived.body.code).toBe("account_archived");

    const zero = await user.post("/v1/transfers").send({ ...base, amount: 0 });
    expect(zero.body.code).toBe("validation_failed");

    expect((await balances(user)).byId[checking]).toBe(100_000);
  });

  it("edita valor e destino com histórico; a edição de gasto não serve para transferência", async () => {
    const { user, checking, savings } = await setup();
    const wallet = (
      await user.post("/v1/accounts").send({ kind: "cash", name: "Carteira", openingBalance: 0 })
    ).body.id as string;
    const created = await user
      .post("/v1/transfers")
      .send({ fromAccountId: checking, toAccountId: savings, amount: 10_000, date: "2026-12-02" });

    const viaEntries = await user
      .patch(`/v1/entries/${created.body.id}`)
      .send({ version: 1, amount: 1 });
    expect(viaEntries.body.code).toBe("not_editable");

    const edited = await user
      .patch(`/v1/transfers/${created.body.id}`)
      .send({ version: 1, amount: 15_000, toAccountId: wallet, date: "2026-12-03" });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({
      amount: 15_000,
      accountId: checking,
      toAccountId: wallet,
      date: "2026-12-03",
      version: 2,
    });
    const now = await balances(user);
    expect(now.byId[checking]).toBe(85_000);
    expect(now.byId[savings]).toBe(20_000);
    expect(now.byId[wallet]).toBe(15_000);

    const stale = await user
      .patch(`/v1/transfers/${created.body.id}`)
      .send({ version: 1, amount: 1 });
    expect(stale.body.code).toBe("version_conflict");
    const same = await user
      .patch(`/v1/transfers/${created.body.id}`)
      .send({ version: 2, toAccountId: checking });
    expect(same.body.code).toBe("same_account");

    const log = await t.prisma.auditLog.findMany({
      where: { entityId: created.body.id },
      orderBy: { createdAt: "asc" },
    });
    expect(log.map((l) => l.action)).toEqual(["create", "update"]);
    expect(log[1]!.changes).toEqual({
      amount: [10_000, 15_000],
      date: ["2026-12-02", "2026-12-03"],
      toAccountId: [savings, wallet],
    });

    // Transferência não se edita pela rota de gasto, e gasto não se edita pela de transferência.
    const expense = await user
      .post("/v1/entries")
      .send({ kind: "expense", amount: 100, date: "2026-12-01", accountId: checking });
    const wrong = await user
      .patch(`/v1/transfers/${expense.body.id}`)
      .send({ version: 1, amount: 1 });
    expect(wrong.body.code).toBe("not_editable");
  });

  it("vai para a lixeira e volta, junto com os dois movimentos", async () => {
    const { user, checking, savings } = await setup();
    const created = await user
      .post("/v1/transfers")
      .send({ fromAccountId: checking, toAccountId: savings, amount: 5_000, date: "2026-12-02" });
    expect((await user.del(`/v1/entries/${created.body.id}`)).status).toBe(204);
    expect((await balances(user)).byId[savings]).toBe(20_000);
    expect((await user.post(`/v1/entries/${created.body.id}/restore`)).status).toBe(200);
    expect((await balances(user)).byId[savings]).toBe(25_000);
  });

  it("clique duplo com a mesma chave transfere uma vez só", async () => {
    const { user, checking, savings } = await setup();
    const body = {
      fromAccountId: checking,
      toAccountId: savings,
      amount: 2_000,
      date: "2026-12-02",
    };
    const first = await user.post("/v1/transfers").set("Idempotency-Key", "transf-0001").send(body);
    const second = await user
      .post("/v1/transfers")
      .set("Idempotency-Key", "transf-0001")
      .send(body);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body.id).toBe(first.body.id);
    expect((await balances(user)).byId[savings]).toBe(22_000);
  });
});

describe("ajuste de saldo (RF-CTA-04)", () => {
  it("grava a diferença para o saldo ficar igual ao do banco, e registra o antes e o depois", async () => {
    const { user, checking } = await setup();
    await user
      .post("/v1/entries")
      .send({ kind: "expense", amount: 4_000, date: "2026-12-01", accountId: checking });
    // O app mostra R$ 960,00; o banco mostra R$ 952,35.
    const res = await user
      .post(`/v1/accounts/${checking}/adjustments`)
      .send({ balance: 95_235, notes: "tarifa que eu esqueci" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      kind: "adjustment",
      amount: 765,
      date: todayInSaoPaulo(),
      accountId: checking,
      movements: [{ accountId: checking, amount: -765 }],
      categoryId: null,
      notes: "tarifa que eu esqueci",
    });
    expect((await balances(user)).byId[checking]).toBe(95_235);

    const log = await t.prisma.auditLog.findFirstOrThrow({ where: { entityId: res.body.id } });
    expect(log.changes).toEqual({
      accountId: [null, checking],
      date: [null, todayInSaoPaulo()],
      amount: [null, -765],
      balance: [96_000, 95_235],
    });

    // Para cima também, com data do passado.
    const up = await user
      .post(`/v1/accounts/${checking}/adjustments`)
      .send({ balance: 100_000, date: "2026-12-10" });
    expect(up.body).toMatchObject({ amount: 4_000, date: "2026-12-10" });
    expect(up.body.movements).toEqual([{ accountId: checking, amount: 4_000 }]);
    // O ajuste posterior de -765 continua no saldo de hoje.
    expect((await balances(user)).byId[checking]).toBe(99_235);

    // Apagar o ajuste devolve o saldo de antes.
    await user.del(`/v1/entries/${up.body.id}`);
    expect((await balances(user)).byId[checking]).toBe(95_235);
  });

  it("um lançamento a pagar não conta: o ajuste usa só o que já foi pago", async () => {
    const { user, checking } = await setup();
    await user.post("/v1/entries").send({
      kind: "expense",
      amount: 50_000,
      date: "2026-12-01",
      dueOn: "2026-12-30",
      paid: false,
      accountId: checking,
    });
    const res = await user.post(`/v1/accounts/${checking}/adjustments`).send({ balance: 100_100 });
    expect(res.body.amount).toBe(100);
  });

  it("recusa saldo igual, cartão, conta arquivada e data futura", async () => {
    const { user, checking, savings } = await setup();
    const equal = await user
      .post(`/v1/accounts/${checking}/adjustments`)
      .send({ balance: 100_000 });
    expect(equal.body.code).toBe("nothing_to_adjust");

    const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
    const card = await t.prisma.account.create({
      data: { spaceId: member.spaceId, kind: "credit_card", name: "Cartão" },
    });
    const onCard = await user.post(`/v1/accounts/${card.id}/adjustments`).send({ balance: 1 });
    expect(onCard.body.code).toBe("card_not_adjustable");

    await user.patch(`/v1/accounts/${savings}`).send({ version: 1, archived: true });
    const archived = await user.post(`/v1/accounts/${savings}/adjustments`).send({ balance: 1 });
    expect(archived.body.code).toBe("account_archived");

    const future = await user
      .post(`/v1/accounts/${checking}/adjustments`)
      .send({ balance: 1, date: "2999-01-01" });
    expect(future.body.code).toBe("date_in_future");

    expect(
      await t.prisma.entry.count({ where: { kind: "adjustment", spaceId: member.spaceId } }),
    ).toBe(0);
  });

  it("repetir com a mesma chave não ajusta duas vezes", async () => {
    const { user, savings } = await setup();
    const send = () =>
      user
        .post(`/v1/accounts/${savings}/adjustments`)
        .set("Idempotency-Key", "ajuste-0001")
        .send({ balance: 25_000 });
    const first = await send();
    const second = await send();
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body.id).toBe(first.body.id);
    expect((await balances(user)).byId[savings]).toBe(25_000);
  });
});
