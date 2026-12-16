import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDaysCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  if (t) await t.close();
});

async function account(user: TestUser) {
  const response = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Conta", openingBalance: 0 });
  expect(response.status).toBe(201);
  return response.body.id as string;
}

async function pending(user: TestUser, accountId: string, dueOn: string, kind = "expense") {
  const response = await user.post("/v1/entries").send({
    kind,
    accountId,
    dueOn,
    date: dueOn,
    amount: 5_000,
    paid: false,
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; version: number };
}

describe("contas a pagar e a receber", () => {
  it("pagina por vencimento, sinaliza atraso e exclui itens de outro mês ou da lixeira", async () => {
    const user = await t.signIn("ana");
    const checking = await account(user);
    const first = await pending(user, checking, "2020-02-10");
    const next = await pending(user, checking, "2020-02-20", "income");
    const removed = await pending(user, checking, "2020-02-15");
    await user.del(`/v1/entries/${removed.id}`);
    await pending(user, checking, "2020-03-01");

    const page = await user.get("/v1/calendar?month=2020-02&limit=1");
    expect(page.status).toBe(200);
    expect(page.body.items).toEqual([
      expect.objectContaining({ id: first.id, status: "overdue", paidOn: null }),
    ]);
    const second = await user.get(
      `/v1/calendar?month=2020-02&limit=1&cursor=${page.body.nextCursor}`,
    );
    expect(second.body.items).toEqual([expect.objectContaining({ id: next.id, kind: "income" })]);
    expect(second.body.nextCursor).toBeNull();
  });

  it("baixa na data escolhida, conserva competência e vencimento e audita a operação", async () => {
    const user = await t.signIn("ana");
    const today = todayInSaoPaulo();
    const dueOn = addDaysCivil(today, -1);
    const checking = await account(user);
    const item = await pending(user, checking, dueOn, "income");
    const future = await user.patch(`/v1/calendar/${item.id}/settle`).send({
      version: item.version,
      paidOn: addDaysCivil(today, 1),
    });
    expect(future.status).toBe(400);
    const settled = await user
      .patch(`/v1/calendar/${item.id}/settle`)
      .send({ version: item.version, paidOn: today });
    expect(settled.status).toBe(200);
    expect(settled.body).toMatchObject({ paid: true, date: dueOn, dueOn });
    const repeat = await user
      .patch(`/v1/calendar/${item.id}/settle`)
      .send({ version: item.version, paidOn: today });
    expect(repeat.status).toBe(409);
    const edited = await user.patch(`/v1/entries/${item.id}`).send({
      version: settled.body.version,
      description: "Pagamento confirmado",
    });
    expect(edited.status).toBe(200);

    const page = await user.get(`/v1/calendar?month=${dueOn.slice(0, 7)}`);
    expect(page.body.items).toEqual([
      expect.objectContaining({ id: item.id, status: "paid", paidOn: today, dueOn }),
    ]);
    const logs = await t.prisma.auditLog.findMany({ where: { entityId: item.id } });
    expect(logs.some((log) => JSON.stringify(log.changes).includes(today))).toBe(true);
  });
});
