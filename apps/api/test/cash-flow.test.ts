import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { CashFlowService } from "../src/cash-flow/cash-flow.service";
import { addDaysCivil, civilDateToDb, todayInSaoPaulo } from "../src/common/civil-date";
import { PrismaService } from "../src/database/prisma.service";
import { SpacesService } from "../src/spaces/spaces.service";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Fluxo de caixa na API (M3-06, RF-FLX-01, RF-FLX-02, RF-FLX-04). A conta é do motor (M3-05); aqui se
// confere que a API junta os dados certos da pessoa: saldo pago, lançamentos a pagar, recorrências e
// faturas do cartão. As recorrências são geradas com a data de hoje de verdade, por isso as datas dos
// testes são contadas a partir de hoje.

let t: TestApp;
const today = todayInSaoPaulo();
const day = (offset: number) => addDaysCivil(today, offset);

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
    return res.body as { id: string };
  };
  return { user, accountId, entry };
}

type Day = { date: string; inflow: number; outflow: number; balance: number };
const dayOf = (body: { days: Day[] }, date: string) => body.days.find((d) => d.date === date);

describe("saldo previsto (RF-FLX-01)", () => {
  it("parte do saldo pago e soma o que está a pagar, no dia do vencimento", async () => {
    const { user, entry } = await person("previsto");
    await entry({ kind: "expense", amount: 20_000, date: day(-3) }); // pago
    await entry({ kind: "expense", amount: 30_000, date: day(0), paid: false, dueOn: day(5) });
    await entry({ kind: "income", amount: 50_000, date: day(10), paid: false });

    const res = await user.get("/v1/cash-flow");
    expect(res.status).toBe(200);
    expect(res.body.today).toBe(today);
    expect(res.body.opening).toBe(80_000);
    expect(res.body.days).toHaveLength(31);
    expect(dayOf(res.body, day(4))).toMatchObject({ outflow: 0, balance: 80_000 });
    expect(dayOf(res.body, day(5))).toMatchObject({ outflow: 30_000, balance: 50_000 });
    expect(dayOf(res.body, day(10))).toMatchObject({ inflow: 50_000, balance: 100_000 });
    expect(res.body.firstNegative).toBeNull();
    expect(res.body.lowest).toEqual({ date: day(5), balance: 50_000 });
  });

  it("o que venceu e não foi pago cai hoje; o que está na lixeira não conta", async () => {
    const { user, entry } = await person("atrasado");
    await entry({ kind: "expense", amount: 10_000, date: day(-10), paid: false, dueOn: day(-2) });
    const trashed = await entry({ kind: "expense", amount: 99_000, date: day(3), paid: false });
    expect((await user.del(`/v1/entries/${trashed.id}`)).status).toBe(204);

    const res = await user.get("/v1/cash-flow");
    expect(res.body.days[0]).toMatchObject({ date: today, outflow: 10_000, balance: 90_000 });
    expect(res.body.days.at(-1).balance).toBe(90_000);
  });

  it("aceita outro horizonte e recusa fora de 1 a 366 dias", async () => {
    const { user } = await person("horizonte");
    const week = await user.get("/v1/cash-flow?days=7");
    expect(week.status).toBe(200);
    expect(week.body.days).toHaveLength(8);
    for (const bad of ["0", "367", "1.5", "abc"]) {
      const res = await user.get(`/v1/cash-flow?days=${bad}`);
      expect(res.status).toBe(400);
    }
  });

  it("conta arquivada fica de fora; sem conta de dinheiro, a previsão vem vazia", async () => {
    const { user, accountId } = await person("arquivada");
    const other = await user
      .post("/v1/accounts")
      .send({ kind: "savings", name: "Guardado", openingBalance: 40_000 });
    expect((await user.get("/v1/cash-flow")).body.opening).toBe(140_000);

    await t.prisma.account.updateMany({
      where: { id: { in: [accountId, other.body.id] } },
      data: { archivedAt: new Date() },
    });
    const res = await user.get("/v1/cash-flow");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ accountIds: [], days: [], opening: 0, firstNegative: null });
  });
});

describe("aviso do dia negativo (RF-FLX-02)", () => {
  it("diz o primeiro dia em que o saldo fica abaixo de zero", async () => {
    const { user, entry } = await person("negativo", 10_000);
    await entry({ kind: "expense", amount: 10_000, date: day(2), paid: false }); // zera: não avisa
    await entry({ kind: "expense", amount: 1, date: day(6), paid: false });

    const res = await user.get("/v1/cash-flow");
    expect(res.body.firstNegative).toBe(day(6));
    expect(res.body.lowest).toEqual({ date: day(6), balance: -1 });
  });
});

describe("recorrências, faturas e parcelas (RF-FLX-04)", () => {
  it("recorrência conta uma vez só: pelo lançamento gerado e, depois do gerado, pela regra", async () => {
    const { user, accountId } = await person("recorrente");
    const created = await user.post("/v1/recurrences").send({
      kind: "expense",
      amount: 9_900,
      accountId,
      frequency: "weekly",
      startDate: day(1),
    });
    expect(created.status).toBe(201);

    // O agendador gera 3 meses à frente; com 120 dias, as últimas semanas vêm só da regra.
    const res = await user.get("/v1/cash-flow?days=120");
    expect(res.status).toBe(200);
    const weeks = res.body.days.filter((d: { outflow: number }) => d.outflow > 0);
    expect(weeks.map((d: { date: string }) => d.date)).toEqual(
      Array.from({ length: 18 }, (_, i) => day(1 + 7 * i)),
    );
    expect(weeks.every((d: { outflow: number }) => d.outflow === 9_900)).toBe(true);
  });

  it("ocorrência gerada e paga não volta pela regra; recorrência pausada não entra", async () => {
    const { user, accountId } = await person("pausada");
    const rec = await user.post("/v1/recurrences").send({
      kind: "income",
      amount: 5_000,
      accountId,
      frequency: "monthly",
      startDate: day(3),
    });
    expect(rec.status).toBe(201);
    const generated = await t.prisma.entry.findFirstOrThrow({
      where: { recurrenceId: rec.body.id, occurrenceDate: civilDateToDb(day(3)) },
    });
    await t.prisma.entry.update({ where: { id: generated.id }, data: { paid: true } });

    let res = await user.get("/v1/cash-flow");
    expect(res.body.opening).toBe(105_000);
    expect(dayOf(res.body, day(3))!.inflow).toBe(0);

    await t.prisma.recurrence.update({
      where: { id: rec.body.id },
      data: { pausedAt: new Date(), generatedUntil: null },
    });
    await t.prisma.entry.deleteMany({ where: { recurrenceId: rec.body.id, paid: false } });
    res = await user.get("/v1/cash-flow?days=120");
    expect(res.body.days.every((d: { inflow: number }) => d.inflow === 0)).toBe(true);
  });

  it("cartão entra pela fatura no vencimento, com as parcelas, e não pela compra", async () => {
    const { user } = await person("cartao");
    const spaceId = await t.app.get(SpacesService).personalSpaceId(user.id);
    const card = await t.prisma.account.create({
      data: { spaceId, kind: "credit_card", name: "Cartão" },
    });
    const invoice = (month: string, due: string, status: "open" | "closed" | "paid" = "open") =>
      t.prisma.invoice.create({
        data: {
          cardAccountId: card.id,
          referenceMonth: month,
          opensOn: civilDateToDb(day(-30)),
          closesOn: civilDateToDb(day(-1)),
          dueOn: civilDateToDb(due),
          status,
        },
      });
    const purchase = (invoiceId: string, amount: number, deletedAt?: Date) =>
      t.prisma.entry.create({
        data: {
          spaceId,
          kind: "expense",
          date: civilDateToDb(day(-5)),
          paid: true,
          deletedAt: deletedAt ?? null,
          movements: {
            create: {
              accountId: card.id,
              amount: BigInt(-amount),
              cashDate: civilDateToDb(day(-5)),
              invoiceId,
            },
          },
        },
      });
    const first = await invoice("2099-01", day(8));
    const second = await invoice("2099-02", day(38)); // parcela no mês seguinte, fora dos 30 dias
    const paid = await invoice("2098-12", day(2), "paid");
    await purchase(first.id, 30_000); // 1ª parcela
    await purchase(first.id, 12_345);
    await purchase(first.id, 50_000, new Date()); // na lixeira
    await purchase(second.id, 30_000); // 2ª parcela
    await purchase(paid.id, 70_000);

    const res = await user.get("/v1/cash-flow");
    expect(res.body.accountIds).not.toContain(card.id);
    expect(res.body.opening).toBe(100_000);
    expect(dayOf(res.body, day(2))!.outflow).toBe(0);
    expect(dayOf(res.body, day(8))).toMatchObject({ outflow: 42_345, balance: 57_655 });
    expect(res.body.days.at(-1).balance).toBe(57_655);

    const longer = await user.get("/v1/cash-flow?days=40");
    expect(dayOf(longer.body, day(38))).toMatchObject({ outflow: 30_000, balance: 27_655 });
  });
});

describe("serviço", () => {
  it("usa o 'hoje' recebido", async () => {
    const { user } = await person("hoje");
    const view = await t.app.get(CashFlowService).forecast(user.id, 3, "2030-01-10");
    expect(view.days.map((d) => d.date)).toEqual([
      "2030-01-10",
      "2030-01-11",
      "2030-01-12",
      "2030-01-13",
    ]);
  });
});

describe("mesmo retrato do banco (revisão do #128)", () => {
  it("todas as buscas rodam numa transação REPEATABLE READ", async () => {
    const { user } = await person("retrato");
    const prisma = t.app.get(PrismaService);
    const original = prisma.$transaction.bind(prisma);
    const options: unknown[] = [];
    const spy = vi.spyOn(prisma, "$transaction").mockImplementation(((fn: never, opts: unknown) => {
      options.push(opts);
      return original(fn, opts as never);
    }) as never);
    try {
      expect((await user.get("/v1/cash-flow")).status).toBe(200);
    } finally {
      spy.mockRestore();
    }
    expect(options).toContainEqual({ isolationLevel: "RepeatableRead" });
  });
});
