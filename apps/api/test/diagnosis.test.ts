import { DiagnosisResult } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { todayInSaoPaulo } from "../src/common/civil-date";
import { DiagnosisService, nextDayOfMonth } from "../src/diagnosis/diagnosis.service";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Diagnóstico, parte 2 (M2-14: RF-DIA-02, 03, 04, 09). "Outro usuário não acessa" fica no
// ownership.test.ts.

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
    .send({ kind: "checking", name: "Banco", openingBalance: 200_000 });
  const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
  const category = async (systemKey: string) =>
    (await t.prisma.category.findFirstOrThrow({ where: { spaceId, systemKey } })).id;
  return { user, spaceId, accountId: account.body.id as string, category };
}

const counts = async (spaceId: string) => ({
  recurrences: await t.prisma.recurrence.count({ where: { spaceId } }),
  debts: await t.prisma.debt.count({ where: { spaceId } }),
});

const consignado = {
  kind: "payroll_loan",
  description: "Consignado",
  monthlyPayment: 45_000,
  remainingInstallments: 30,
  remainingPrincipal: 1_000_000,
  monthlyRate: 180,
};

describe("primeira data no dia informado", () => {
  it("começa hoje ou depois; no mês sem o dia, vale o último dia do mês", () => {
    expect(nextDayOfMonth("2026-12-15", 20)).toBe("2026-12-20");
    expect(nextDayOfMonth("2026-12-15", 15)).toBe("2026-12-15");
    // O salário do dia 5 deste mês já caiu: começa no mês que vem.
    expect(nextDayOfMonth("2026-12-15", 5)).toBe("2027-01-05");
    // Os casos da revisão do Oman no #109: o mês curto não fica sem a conta.
    expect(nextDayOfMonth("2027-04-10", 31)).toBe("2027-04-30");
    expect(nextDayOfMonth("2027-02-05", 30)).toBe("2027-02-28");
    expect(nextDayOfMonth("2028-02-05", 30)).toBe("2028-02-29");
    expect(nextDayOfMonth("2027-04-30", 31)).toBe("2027-04-30");
    // Fevereiro curto já passou: o mês que vem tem o dia inteiro.
    expect(nextDayOfMonth("2027-01-31", 30)).toBe("2027-02-28");
    expect(nextDayOfMonth("2027-12-31", 31)).toBe("2027-12-31");
    expect(nextDayOfMonth("2027-12-20", 10)).toBe("2028-01-10");
  });

  it("aluguel do dia 31 começando em abril: 30/04 e depois volta para 31/05", async () => {
    const { user, spaceId, accountId } = await setup();
    const service = t.app.get(DiagnosisService);
    const result = await t.prisma.$transaction((tx) =>
      service.completeInTx(
        tx,
        spaceId,
        user.id,
        {
          goal: "home",
          durationSeconds: 60,
          accountId,
          incomes: [],
          fixedExpenses: [{ amount: 150_000, dayOfMonth: 31, description: "Aluguel" }],
          debts: [],
        },
        "2027-04-10",
      ),
    );
    const [rent] = result.recurrences;
    expect(rent).toMatchObject({ startDate: "2027-04-30" });
    const row = await t.prisma.recurrence.findUniqueOrThrow({ where: { id: rent!.id } });
    expect(row.dayOfMonth).toBe(31);
    const dates = (
      await t.prisma.entry.findMany({ where: { recurrenceId: rent!.id }, orderBy: { date: "asc" } })
    ).map((e) => e.date.toISOString().slice(0, 10));
    expect(dates.slice(0, 2)).toEqual(["2027-04-30", "2027-05-31"]);
  });
});

describe("concluir o diagnóstico (RF-DIA-09)", () => {
  it("renda e gastos fixos viram contas recorrentes; dívidas viram registros de dívida", async () => {
    const { user, spaceId, accountId, category } = await setup();
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    const res = await user.post("/v1/diagnosis").send({
      goal: "car",
      durationSeconds: 245,
      accountId,
      incomes: [{ amount: 350_000, dayOfMonth: 5, categoryId: await category("salary") }],
      fixedExpenses: [
        {
          amount: 120_000,
          dayOfMonth: 10,
          categoryId: await category("housing"),
          description: "Aluguel",
        },
        { amount: 9_990, dayOfMonth: 31 },
      ],
      debts: [
        consignado,
        // Quem não sabe o saldo nem os juros manda nulo, e continua nulo.
        {
          kind: "credit_card",
          monthlyPayment: 20_000,
          remainingInstallments: 4,
          remainingPrincipal: null,
          monthlyRate: null,
        },
      ],
    });
    expect(res.status).toBe(201);
    // A resposta tem os campos do contrato, nem mais nem menos (RNF-API-07).
    expect(DiagnosisResult.parse(res.body)).toEqual(res.body);

    expect(res.body.recurrences).toHaveLength(3);
    expect(res.body.recurrences[0]).toMatchObject({
      kind: "income",
      amount: 350_000,
      frequency: "monthly",
      interval: 1,
      startDate: nextDayOfMonth(today, 5),
      endDate: null,
    });
    expect(res.body.recurrences[1]).toMatchObject({ kind: "expense", description: "Aluguel" });
    expect(res.body.recurrences[2].startDate).toBe(nextDayOfMonth(today, 31));
    // Os lançamentos já ficam gerados, como em qualquer conta recorrente, e nenhum antes de hoje.
    const generated = await t.prisma.entry.findMany({
      where: { spaceId, recurrenceId: { not: null } },
    });
    expect(generated.length).toBeGreaterThan(0);
    expect(generated.every((e) => e.date.toISOString().slice(0, 10) >= today)).toBe(true);

    expect(res.body.debts).toEqual([
      { ...consignado, id: expect.any(String), version: 1 },
      {
        id: expect.any(String),
        kind: "credit_card",
        description: null,
        monthlyPayment: 20_000,
        remainingInstallments: 4,
        remainingPrincipal: null,
        monthlyRate: null,
        version: 1,
      },
    ]);
    const audits = await t.prisma.auditLog.count({
      where: { spaceId, entityType: "debt", action: "create" },
    });
    expect(audits).toBe(2);

    // Métrica: o quê, nunca quem, e nenhum valor em reais (RF-DIA-08).
    expect(track).toHaveBeenCalledWith("diagnosis_completed", {
      goal: "car",
      durationSeconds: 245,
      incomes: 1,
      fixedExpenses: 2,
      debts: 2,
      debtsWithUnknownRate: 1,
    });
    track.mockRestore();
  });

  it("só dívidas não precisa de conta; renda sem conta é recusada", async () => {
    const { user, spaceId } = await setup();
    const onlyDebts = await user.post("/v1/diagnosis").send({
      goal: "home",
      durationSeconds: 60,
      incomes: [],
      fixedExpenses: [],
      debts: [consignado],
    });
    expect(onlyDebts.status).toBe(201);
    expect(await counts(spaceId)).toEqual({ recurrences: 0, debts: 1 });

    const noAccount = await user.post("/v1/diagnosis").send({
      goal: "home",
      durationSeconds: 60,
      incomes: [{ amount: 100_000, dayOfMonth: 5 }],
      fixedExpenses: [],
      debts: [],
    });
    expect(noAccount.status).toBe(400);
    expect(await counts(spaceId)).toEqual({ recurrences: 0, debts: 1 });
  });

  it("é tudo ou nada: um item errado não deixa nada gravado", async () => {
    const { user, spaceId, accountId, category } = await setup();
    const res = await user.post("/v1/diagnosis").send({
      goal: "motorcycle",
      durationSeconds: 90,
      accountId,
      incomes: [{ amount: 300_000, dayOfMonth: 5 }],
      // Categoria de entrada num gasto fixo.
      fixedExpenses: [{ amount: 50_000, dayOfMonth: 10, categoryId: await category("salary") }],
      debts: [consignado],
    });
    expect(res.body.code).toBe("category_kind_mismatch");
    expect(await counts(spaceId)).toEqual({ recurrences: 0, debts: 0 });
  });

  it("recusa valores impossíveis", async () => {
    const { user, accountId } = await setup();
    const base = {
      goal: "car",
      durationSeconds: 10,
      accountId,
      incomes: [],
      fixedExpenses: [],
      debts: [],
    };
    const bad = [
      { incomes: [{ amount: 0, dayOfMonth: 5 }] },
      { fixedExpenses: [{ amount: 100, dayOfMonth: 32 }] },
      { debts: [{ ...consignado, remainingInstallments: 0 }] },
      { debts: [{ ...consignado, monthlyRate: -1 }] },
      { debts: [{ ...consignado, remainingPrincipal: undefined }] },
      { goal: "viagem" },
    ];
    for (const change of bad) {
      expect((await user.post("/v1/diagnosis").send({ ...base, ...change })).status).toBe(400);
    }
  });

  it("com a mesma chave, repete a resposta sem gravar nem contar de novo", async () => {
    const { user, spaceId, accountId } = await setup();
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    const body = {
      goal: "car",
      durationSeconds: 120,
      accountId,
      incomes: [{ amount: 300_000, dayOfMonth: 5 }],
      fixedExpenses: [],
      debts: [consignado],
    };
    const first = await user
      .post("/v1/diagnosis")
      .set("Idempotency-Key", "diagnostico-ana-001")
      .send(body);
    const again = await user
      .post("/v1/diagnosis")
      .set("Idempotency-Key", "diagnostico-ana-001")
      .send(body);
    expect(again.status).toBe(201);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body).toEqual(first.body);
    expect(await counts(spaceId)).toEqual({ recurrences: 1, debts: 1 });
    expect(track.mock.calls.filter(([name]) => name === "diagnosis_completed")).toHaveLength(1);
    track.mockRestore();
  });

  it("falha na métrica não desfaz o diagnóstico", async () => {
    const { user, spaceId } = await setup();
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    track.mockRejectedValueOnce(new Error("Métrica indisponível"));
    const res = await user.post("/v1/diagnosis").send({
      goal: "car",
      durationSeconds: 5,
      incomes: [],
      fixedExpenses: [],
      debts: [consignado],
    });
    expect(res.status).toBe(201);
    expect(await counts(spaceId)).toEqual({ recurrences: 0, debts: 1 });
    track.mockRestore();
  });
});
