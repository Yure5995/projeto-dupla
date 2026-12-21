import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDaysCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Início completo (M3-13, RF-NAV-03): as próximas contas que o Início mostra. Saldo e retrato do mês
// são do M2-15; orçamento e alertas o Início lê nas rotas do M3-02 e do M3-03.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

describe("GET /v1/home/summary · próximas contas", () => {
  it("lista as atrasadas e as dos próximos 7 dias, da mais antiga para a mais nova", async () => {
    const ana = await t.signIn("inicio-proximas");
    const account = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 100_000 });
    expect(account.status).toBe(201);
    const accountId = account.body.id as string;
    const today = todayInSaoPaulo();
    const entry = async (body: Record<string, unknown>) => {
      const res = await ana.post("/v1/entries").send({ accountId, ...body });
      expect(res.status).toBe(201);
      return res.body.id as string;
    };

    const late = await entry({
      kind: "expense",
      amount: 5_000,
      date: addDaysCivil(today, -3),
      paid: false,
      description: "Luz",
    });
    const soon = await entry({
      kind: "income",
      amount: 80_000,
      date: today,
      dueOn: addDaysCivil(today, 2),
      paid: false,
      description: "Salário",
    });
    // Fora: paga, longe demais e apagada.
    await entry({ kind: "expense", amount: 1_000, date: today, paid: true });
    await entry({ kind: "expense", amount: 1_000, date: addDaysCivil(today, 8), paid: false });
    const gone = await entry({ kind: "expense", amount: 1_000, date: today, paid: false });
    expect((await ana.del(`/v1/entries/${gone}`)).status).toBe(204);

    const res = await ana.get("/v1/home/summary");
    expect(res.status).toBe(200);
    expect(res.body.upcoming).toEqual([
      {
        id: late,
        kind: "expense",
        description: "Luz",
        dueOn: addDaysCivil(today, -3),
        amount: 5_000,
        overdue: true,
      },
      {
        id: soon,
        kind: "income",
        description: "Salário",
        dueOn: addDaysCivil(today, 2),
        amount: 80_000,
        overdue: false,
      },
    ]);
  });

  it("mostra no máximo 5 contas", async () => {
    const bia = await t.signIn("inicio-limite");
    const account = await bia
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 0 });
    const today = todayInSaoPaulo();
    for (let i = 0; i < 7; i++) {
      const res = await bia.post("/v1/entries").send({
        accountId: account.body.id,
        kind: "expense",
        amount: 100 + i,
        date: addDaysCivil(today, i - 3),
        paid: false,
      });
      expect(res.status).toBe(201);
    }
    const res = await bia.get("/v1/home/summary");
    expect(res.body.upcoming).toHaveLength(5);
    expect(res.body.upcoming[0].dueOn).toBe(addDaysCivil(today, -3));
  });
});

// M2-26: "Deve" soma as dívidas cadastradas. "Outra pessoa não vê" fica também no ownership.test.ts.
describe("GET /v1/home/summary · quanto deve", () => {
  const debt = (changes: Record<string, unknown>) => ({
    kind: "personal_loan",
    monthlyPayment: 10_000,
    remainingInstallments: 12,
    remainingPrincipal: 100_000,
    monthlyRate: null,
    ...changes,
  });
  const diagnose = async (user: Awaited<ReturnType<TestApp["signIn"]>>, debts: object[]) => {
    const res = await user
      .post("/v1/diagnosis")
      .send({ goal: "car", durationSeconds: 60, incomes: [], fixedExpenses: [], debts });
    expect(res.status).toBe(201);
    return res.body.debts as { id: string }[];
  };

  it("soma as dívidas às contas a pagar, sem mudar o que entrou, saiu e sobrou", async () => {
    const ana = await t.signIn("deve-ana");
    const bia = await t.signIn("deve-bia");
    const account = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 0 });
    const bill = await ana.post("/v1/entries").send({
      accountId: account.body.id,
      kind: "expense",
      amount: 3_000,
      date: todayInSaoPaulo(),
      paid: false,
    });
    expect(bill.status).toBe(201);
    const before = (await ana.get("/v1/home/summary")).body;
    expect(before).toMatchObject({ owed: 3_000, debtsWithoutBalance: 0 });

    // Comum, quitada (nada a pagar) e sem saldo informado.
    await diagnose(ana, [
      debt({}),
      debt({ remainingPrincipal: 0 }),
      debt({ remainingPrincipal: null }),
    ]);
    expect((await ana.get("/v1/home/summary")).body).toEqual({
      ...before,
      owed: 103_000,
      debtsWithoutBalance: 1,
    });
    expect((await bia.get("/v1/home/summary")).body).toMatchObject({
      owed: 0,
      debtsWithoutBalance: 0,
    });
  });

  it("dívida apagada não conta", async () => {
    const user = await t.signIn("deve-apagada");
    const [gone] = await diagnose(user, [debt({}), debt({ remainingPrincipal: 5_000 })]);
    await t.prisma.debt.update({ where: { id: gone!.id }, data: { deletedAt: new Date() } });
    expect((await user.get("/v1/home/summary")).body.owed).toBe(5_000);
  });

  it("dívida de cartão conta uma vez só, mesmo com a compra na fatura", async () => {
    const user = await t.signIn("deve-cartao");
    const card = await user
      .post("/v1/cards")
      .send({ name: "Cartão", creditLimit: 500_000, closingDay: 25, dueDay: 5 });
    expect(card.status).toBe(201);
    const purchase = await user
      .post(`/v1/cards/${card.body.id}/purchases`)
      .send({ amount: 40_000, date: todayInSaoPaulo() });
    expect(purchase.status).toBe(201);
    // A fatura aparece no cartão dela, e não em "Deve".
    expect((await user.get("/v1/home/summary")).body).toMatchObject({ expense: 40_000, owed: 0 });

    await diagnose(user, [debt({ kind: "credit_card", remainingPrincipal: 40_000 })]);
    expect((await user.get("/v1/home/summary")).body).toMatchObject({
      expense: 40_000,
      owed: 40_000,
    });
  });
});
