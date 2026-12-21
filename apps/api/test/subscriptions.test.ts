import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addMonthsCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Assinaturas (M3-27, RF-ASS-01): marcar uma conta recorrente de gasto como assinatura e ver a lista com o
// total por mês e por ano. "Outro usuário não acessa" fica no ownership.test.ts.

let t: TestApp;
const today = todayInSaoPaulo();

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
    .send({ kind: "checking", name: "Banco", openingBalance: 300_000, openingDate: "2026-01-01" });
  const accountId = account.body.id as string;
  const recurrence = async (body: Record<string, unknown>) => {
    const res = await user.post("/v1/recurrences").send({
      kind: "expense",
      accountId,
      frequency: "monthly",
      startDate: today,
      ...body,
    });
    expect(res.status).toBe(201);
    return res.body as { id: string; version: number; isSubscription: boolean };
  };
  return { user, recurrence };
}

const entriesOf = (recurrenceId: string) =>
  t.prisma.entry.count({ where: { recurrenceId, deletedAt: null } });

describe("lista de assinaturas", () => {
  it("só gastos marcados, com o total dos próximos 12 meses e por mês", async () => {
    const { user, recurrence } = await setup();
    const streaming = await recurrence({
      amount: 3_990,
      description: "Streaming",
      isSubscription: true,
    });
    const software = await recurrence({
      amount: 12_000,
      description: "Programa",
      frequency: "yearly",
      isSubscription: true,
    });
    await recurrence({ amount: 150_000, description: "Aluguel" });
    await recurrence({ kind: "income", amount: 500_000, isSubscription: true });

    const res = await user.get("/v1/recurrences/subscriptions");
    expect(res.status).toBe(200);
    expect(res.body.from).toBe(today);
    expect(res.body.to > addMonthsCivil(today, 11)).toBe(true);
    expect(res.body.to < addMonthsCivil(today, 12)).toBe(true);
    expect(
      res.body.items.map((s: { id: string; yearlyAmount: number; monthlyAmount: number }) => [
        s.id,
        s.yearlyAmount,
        s.monthlyAmount,
      ]),
    ).toEqual([
      [streaming.id, 47_880, 3_990],
      [software.id, 12_000, 1_000],
    ]);
    expect(res.body.items[0].isSubscription).toBe(true);
    expect(res.body.yearlyTotal).toBe(59_880);
    expect(res.body.monthlyTotal).toBe(4_990);
  });

  it("sem assinaturas, a lista vem vazia e os totais zerados", async () => {
    const { user, recurrence } = await setup();
    await recurrence({ amount: 9_990, description: "Internet" });
    const res = await user.get("/v1/recurrences/subscriptions");
    expect(res.body).toMatchObject({ items: [], monthlyTotal: 0, yearlyTotal: 0 });
  });

  it("assinatura parada ou que já acabou sai da lista", async () => {
    const { user, recurrence } = await setup();
    const stopped = await recurrence({ amount: 2_000, isSubscription: true });
    await recurrence({
      amount: 3_000,
      isSubscription: true,
      startDate: "2026-01-05",
      endDate: "2026-02-05",
    });
    expect((await user.del(`/v1/recurrences/${stopped.id}`)).status).toBe(204);
    expect((await user.get("/v1/recurrences/subscriptions")).body.items).toEqual([]);
  });
});

describe("marcar como assinatura", () => {
  it("muda só a marca: mesma recorrência, mesmos lançamentos, e fica no histórico", async () => {
    const { user, recurrence } = await setup();
    const gym = await recurrence({ amount: 11_990, description: "Academia" });
    const before = await entriesOf(gym.id);

    const marked = await user
      .patch(`/v1/recurrences/${gym.id}/subscription`)
      .send({ version: gym.version, isSubscription: true });
    expect(marked.status).toBe(200);
    expect(marked.body).toMatchObject({ id: gym.id, isSubscription: true, version: 2 });
    expect(await entriesOf(gym.id)).toBe(before);
    expect(
      (await user.get("/v1/recurrences/subscriptions")).body.items.map((s: { id: string }) => s.id),
    ).toEqual([gym.id]);

    const audit = await t.prisma.auditLog.findMany({
      where: { entityId: gym.id, action: "update" },
    });
    expect(audit.map((a) => a.changes)).toEqual([{ isSubscription: [false, true] }]);

    const unmarked = await user
      .patch(`/v1/recurrences/${gym.id}/subscription`)
      .send({ version: 2, isSubscription: false });
    expect(unmarked.body).toMatchObject({ id: gym.id, isSubscription: false, version: 3 });
    expect((await user.get("/v1/recurrences/subscriptions")).body.items).toEqual([]);
  });

  it("marcar o que já está marcado não muda a versão", async () => {
    const { user, recurrence } = await setup();
    const music = await recurrence({ amount: 2_190, isSubscription: true });
    const res = await user
      .patch(`/v1/recurrences/${music.id}/subscription`)
      .send({ version: 1, isSubscription: true });
    expect(res.status).toBe(200);
    expect(res.body.version).toBe(1);
  });

  it("recusa entrada, versão velha e recorrência que não existe", async () => {
    const { user, recurrence } = await setup();
    const salary = await recurrence({ kind: "income", amount: 500_000 });
    const income = await user
      .patch(`/v1/recurrences/${salary.id}/subscription`)
      .send({ version: 1, isSubscription: true });
    expect(income.status).toBe(400);
    expect(income.body.code).toBe("not_an_expense");

    const gym = await recurrence({ amount: 11_990 });
    const stale = await user
      .patch(`/v1/recurrences/${gym.id}/subscription`)
      .send({ version: 2, isSubscription: true });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");

    const missing = await user
      .patch("/v1/recurrences/0190c3a4-0000-7000-8000-000000000000/subscription")
      .send({ version: 1, isSubscription: true });
    expect(missing.status).toBe(404);
  });
});
