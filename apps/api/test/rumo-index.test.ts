import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDaysCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Índice Rumo na API (M6-09, RF-IND-01). A conta é testada no motor (M6-08); aqui, de onde vêm os
// dados. "Outro usuário não acessa" fica em `ownership.test.ts`.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

type Factor = { key: string; available: boolean; value: number | null; done: number | null };
const factorOf = (body: { factors: Factor[] }, key: string) =>
  body.factors.find((f) => f.key === key)!;

describe("índice", () => {
  it("quem acabou de chegar ainda não tem nota, e vê o período de 4 semanas", async () => {
    const user = await t.signIn("indice-novo");
    const today = todayInSaoPaulo();
    const res = await user.get("/v1/index");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "notEnoughData",
      reason: "tooNew",
      today,
      period: { from: addDaysCivil(today, -27), to: today },
    });
    expect(res.body.factors.map((f: Factor) => [f.key, f.available])).toEqual([
      ["recording", false],
      ["bills", false],
      ["budget", false],
      ["forecast", false],
      ["goal", false],
    ]);
    expect(res.body).not.toHaveProperty("score");
  });

  it("calcula a nota com os lançamentos, as contas, o orçamento, a previsão e a meta", async () => {
    const user = await t.signIn("indice-cheio");
    const today = todayInSaoPaulo();
    const day = (offset: number) => addDaysCivil(today, offset);
    const account = await user
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 100_000 });
    expect(account.status).toBe(201);
    const accountId = account.body.id as string;
    const entry = async (body: Record<string, unknown>) => {
      const res = await user.post("/v1/entries").send({ accountId, amount: 5_000, ...body });
      expect(res.status).toBe(201);
      return res.body as { id: string; version: number };
    };

    // Primeiro lançamento há 20 dias: 3 semanas contam, e a do meio ficou sem lançamento.
    const first = await entry({ kind: "expense", date: day(-20) });
    await t.prisma.entry.update({
      where: { id: first.id },
      data: { createdAt: new Date(Date.now() - 20 * 86_400_000) },
    });

    // Três contas vencidas no período: uma paga no dia, uma paga atrasada e uma em aberto.
    await entry({ kind: "expense", date: day(-5), dueOn: day(-5), paid: true });
    const late = await entry({ kind: "expense", date: day(-4), dueOn: day(-4), paid: false });
    const settled = await user
      .patch(`/v1/calendar/${late.id}/settle`)
      .send({ version: late.version, paidOn: day(-1) });
    expect(settled.status).toBe(200);
    await entry({ kind: "expense", date: day(-2), dueOn: day(-2), paid: false });
    // A que vence hoje ainda pode ser paga: fica de fora.
    await entry({ kind: "expense", date: today, dueOn: today, paid: false });

    const category = await user
      .post("/v1/categories")
      .send({ name: "Passeios do índice", kind: "expense" });
    expect(category.status).toBe(201);
    const budget = await user
      .put(`/v1/budgets/${today.slice(0, 7)}`)
      .send({ limits: [{ categoryId: category.body.id, amount: 100_000 }] });
    expect(budget.status).toBe(200);

    const goal = await user
      .post("/v1/goal")
      .send({ kind: "car", target: 10_000, desiredMonth: day(400).slice(0, 7) });
    expect(goal.status).toBe(201);
    const contribution = await user
      .post("/v1/goal/contributions")
      .send({ date: today, amount: 10_000 });
    expect(contribution.status).toBe(201);

    const res = await user.get("/v1/index");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ready");
    expect(factorOf(res.body, "recording")).toMatchObject({ done: 2, total: 3 });
    expect(factorOf(res.body, "bills")).toMatchObject({ done: 1, total: 3 });
    expect(factorOf(res.body, "budget")).toMatchObject({ done: 1, total: 1, value: 10_000 });
    expect(factorOf(res.body, "forecast")).toMatchObject({ available: true, value: 10_000 });
    expect(factorOf(res.body, "goal")).toMatchObject({ available: true, value: 10_000 });
    // 25 × 66,66% + 25 × 33,33% + 20 + 15 + 15 = 74,99 → 75.
    expect(res.body.score).toBe(75);

    // A nota não é guardada: o mesmo pedido dá a mesma resposta, sem criar nada.
    expect((await user.get("/v1/index")).body).toEqual(res.body);
  });

  it("lançamento gerado pela recorrência não conta como dia com lançamento", async () => {
    const user = await t.signIn("indice-recorrencia");
    const account = await user
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 0 });
    expect(account.status).toBe(201);
    const recurrence = await user.post("/v1/recurrences").send({
      kind: "expense",
      accountId: account.body.id,
      amount: 1_000,
      frequency: "monthly",
      startDate: todayInSaoPaulo(),
    });
    expect(recurrence.status).toBe(201);
    const generated = await t.prisma.entry.count({
      where: { recurrenceId: recurrence.body.id },
    });
    const res = await user.get("/v1/index");
    expect(factorOf(res.body, "recording").available).toBe(false);
    // Confere que o teste exercita o caso: a recorrência gerou ao menos um lançamento.
    expect(generated).toBeGreaterThan(0);
  });
});
