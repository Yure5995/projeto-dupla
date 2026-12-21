import { readFileSync } from "node:fs";
import path from "node:path";

import { comparePaths } from "@rumo/motor";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { addMonthsCivil, civilDateToDb, todayInSaoPaulo } from "../src/common/civil-date";
import { loadPartners } from "../src/partners/load-partners";
import { DEFAULT_SAVINGS_MONTHLY_RATE } from "../src/plans/plans.assumptions";
import { PLAN_TEXTS } from "../src/plans/plans.texts";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Comparador na API (M4-03, RF-CMP-03, 05, 06, 07). A conta é do motor (M4-01, M4-02): aqui o teste
// confere que a API passa os dados certos para ele, junta os parceiros e devolve premissas e comissão.
// "Outro usuário não acessa" fica no ownership.test.ts.

interface Option {
  path: string;
  reachable: boolean;
  firstPayment: number | null;
  lastPayment: number | null;
  termMonths: number | null;
  totalCost: number | null;
  partner: { id: string; name: string; fictitious: boolean } | null;
  commission: { rate: number; amount: number } | null;
  fit: { highestPayment: number | null; fits: boolean | null; margin: number | null };
  assumptions: {
    termMonths: number | null;
    termLimited: boolean;
    validFrom: string | null;
    adminFeeRate: number | null;
    monthlyRate: number | null;
    downPayment: number | null;
  };
}
interface Comparison {
  today: string;
  motorVersion: string;
  goal: { kind: string; target: number; saved: number };
  surplus: { months: string[]; averageSurplus: number; available: number };
  assumptions: { savingsMonthlyRate: number; savingsMonthlyDeposit: number };
  options: Option[];
}

let t: TestApp;
const partnersFile: unknown = JSON.parse(
  readFileSync(path.resolve(__dirname, "../prisma/data/partners.test.json"), "utf8"),
);

beforeAll(async () => {
  t = await startTestApp();
});
beforeEach(async () => {
  await t.prisma.partner.deleteMany();
  await loadPartners(t.prisma, partnersFile, { production: false, today: "2026-12-01" });
});
afterAll(async () => {
  await t.prisma.partner.deleteMany();
  await t.close();
});

const thisMonth = () => todayInSaoPaulo().slice(0, 7);
const monthFrom = (months: number) => addMonthsCivil(`${thisMonth()}-01`, months).slice(0, 7);
const price = 5_000_000;
const saved = 1_000_000;

const withGoal = async (label = "ana") => {
  const user = await t.signIn(label);
  const goal = await user
    .post("/v1/goal")
    .send({ kind: "car", target: price, initial: saved, desiredMonth: monthFrom(24) });
  expect(goal.status, JSON.stringify(goal.body)).toBe(201);
  return user;
};

const compare = async (user: TestUser, body: Record<string, unknown> = {}) => {
  const res = await user.post("/v1/plan/compare").send(body);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Comparison;
};

const find = (result: Comparison, pathName: string) =>
  result.options.find((o) => o.path === pathName)!;

describe("comparador (RF-CMP-03, 05, 06, 07)", () => {
  it("sem meta, pede para criar a meta", async () => {
    const user = await t.signIn("ana");
    const res = await user.post("/v1/plan/compare").send({});
    expect(res.status).toBe(404);
    expect(res.body.message).toBe(PLAN_TEXTS.noGoal);
  });

  it("junta juntar, consórcio e financiamento dos parceiros, na ordem do custo total", async () => {
    const user = await withGoal();
    const result = await compare(user);

    expect(result.today).toBe(todayInSaoPaulo());
    expect(result.goal).toMatchObject({ kind: "car", target: price, saved });
    // Quem começou agora não tem meses para a média: sobra zero, e juntar fica só com o rendimento.
    expect(result.surplus).toMatchObject({ months: [], averageSurplus: 0, available: 0 });
    expect(result.assumptions).toEqual({
      savingsMonthlyRate: DEFAULT_SAVINGS_MONTHLY_RATE,
      savingsMonthlyDeposit: 0,
    });
    expect(result.options.map((o) => o.path).sort()).toEqual([
      "consortium",
      "financing_price",
      "financing_sac",
      "savings",
    ]);
    // Do menor custo total para o maior.
    const costs = result.options.map((o) => o.totalCost!);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    // Sem depósito, o guardado chega ao bem só rendendo, e demora décadas.
    expect(find(result, "savings").termMonths).toBeGreaterThan(300);

    // As contas batem com o motor, com as taxas do parceiro.
    const consortium = find(result, "consortium");
    const [expected] = comparePaths({
      assetPrice: price as MoneyCents,
      savedAmount: saved as MoneyCents,
      consortium: {
        plan: {
          creditAmount: price as MoneyCents,
          termMonths: 80,
          adminFeeRate: 1_500 as BasisPoints,
          reserveFundRate: 200 as BasisPoints,
        },
      },
    });
    expect(consortium).toMatchObject({ ...expected });
    expect(consortium.partner).toMatchObject({
      name: "Consórcio Teste (fictício)",
      fictitious: true,
    });
    expect(consortium.assumptions).toMatchObject({
      termMonths: 80,
      termLimited: false,
      validFrom: "2026-12-01",
      adminFeeRate: 1_500,
      monthlyRate: null,
    });

    const price_ = find(result, "financing_price");
    expect(price_.assumptions).toMatchObject({
      termMonths: 60,
      monthlyRate: 200,
      downPayment: saved,
    });
    expect(price_.partner?.name).toBe("Financiamento Teste (fictício)");
  });

  it("mostra a comissão de cada parceiro e ela não muda a ordem (RF-CMP-04, 05)", async () => {
    const user = await withGoal();
    const result = await compare(user);
    // 1% da carta no consórcio; 1% do valor financiado no financiamento.
    expect(find(result, "consortium").commission).toEqual({ rate: 100, amount: 50_000 });
    expect(find(result, "financing_sac").commission).toEqual({ rate: 100, amount: 40_000 });
    expect(find(result, "savings").commission).toBeNull();
    expect(find(result, "savings").partner).toBeNull();

    // Comissão bem maior no financiamento não muda nada na conta nem na ordem.
    await t.prisma.partnerTerms.updateMany({
      where: { monthlyRate: { not: null } },
      data: { commissionRate: 5_000 },
    });
    const again = await compare(user);
    expect(again.options.map((o) => o.path)).toEqual(result.options.map((o) => o.path));
    expect(find(again, "financing_sac").totalCost).toBe(find(result, "financing_sac").totalCost);
    expect(find(again, "financing_sac").commission).toEqual({ rate: 5_000, amount: 2_000_000 });
  });

  it("usa a sobra dos 3 meses anteriores para juntar e para dizer se cabe (RF-CMP-03)", async () => {
    const user = await withGoal();
    const me = await user.get("/v1/me");
    expect(me.status).toBe(200);
    // A pessoa usa o app há meses: os 3 meses antes do atual entram na média.
    await t.prisma.space.updateMany({
      where: { members: { some: { userId: me.body.id } } },
      data: { createdAt: civilDateToDb(addMonthsCivil(`${thisMonth()}-01`, -6)) },
    });
    const account = await user.post("/v1/accounts").send({
      kind: "checking",
      name: "Banco",
      openingBalance: 0,
      openingDate: addMonthsCivil(`${thisMonth()}-01`, -6),
    });
    expect(account.status, JSON.stringify(account.body)).toBe(201);
    for (const back of [1, 2, 3]) {
      const date = addMonthsCivil(`${thisMonth()}-05`, -back);
      for (const [kind, amount] of [
        ["income", 600_000],
        ["expense", 300_000],
      ] as const) {
        const res = await user
          .post("/v1/entries")
          .send({ kind, amount, date, accountId: account.body.id });
        expect(res.status, JSON.stringify(res.body)).toBe(201);
      }
    }

    const result = await compare(user);
    expect(result.surplus.months).toEqual([monthFrom(-1), monthFrom(-2), monthFrom(-3)]);
    expect(result.surplus).toMatchObject({ averageSurplus: 300_000, available: 300_000 });
    expect(result.assumptions.savingsMonthlyDeposit).toBe(300_000);
    expect(find(result, "savings").reachable).toBe(true);
    for (const option of result.options.filter((o) => o.reachable && o.firstPayment !== null)) {
      const highest = Math.max(option.firstPayment!, option.lastPayment!);
      expect(option.fit).toEqual({
        highestPayment: highest,
        fits: 300_000 >= highest,
        margin: 300_000 - highest,
      });
    }
  });

  it("aceita trocar entrada, prazo, lance e rendimento na mesma chamada (RF-CMP-07)", async () => {
    const user = await withGoal();
    const result = await compare(user, {
      downPayment: 2_000_000,
      termMonths: 70,
      bid: { contemplationMonth: 12, ownFunds: 500_000 },
      savingsRate: 80,
    });
    expect(result.assumptions.savingsMonthlyRate).toBe(80);
    expect(find(result, "consortium").assumptions).toMatchObject({
      termMonths: 70,
      termLimited: false,
    });
    expect(find(result, "consortium_bid")).toMatchObject({ reachable: true });
    // O financiamento do parceiro vai até 60 meses: o prazo pedido fica no máximo dele.
    expect(find(result, "financing_price").assumptions).toMatchObject({
      termMonths: 60,
      termLimited: true,
      downPayment: 2_000_000,
    });
    expect(find(result, "financing_price").commission).toEqual({ rate: 100, amount: 30_000 });
  });

  it("premissa impossível volta com a explicação do motor", async () => {
    const user = await withGoal();
    const res = await user
      .post("/v1/plan/compare")
      .send({ termMonths: 10, bid: { contemplationMonth: 20, ownFunds: 100 } });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe("invalid_assumptions");
    expect(res.body.message).toContain("lance");

    const bad = await user.post("/v1/plan/compare").send({ termMonths: 0 });
    expect(bad.status).toBe(400);
  });

  it("usa só as taxas que valem hoje e deixa de fora parceiro arquivado", async () => {
    const user = await withGoal();
    const consortium = await t.prisma.partner.findFirstOrThrow({ where: { kind: "consortium" } });
    // Taxa nova que só vale no futuro: ainda não entra.
    await t.prisma.partnerTerms.create({
      data: {
        partnerId: consortium.id,
        assetKind: "car",
        validFrom: civilDateToDb(addMonthsCivil(todayInSaoPaulo(), 2)),
        maxMonths: 80,
        commissionRate: 100,
        adminFeeRate: 9_000,
        reserveFundRate: 200,
      },
    });
    expect(find(await compare(user), "consortium").assumptions.adminFeeRate).toBe(1_500);

    await t.prisma.partner.update({
      where: { id: consortium.id },
      data: { archivedAt: new Date() },
    });
    const result = await compare(user);
    expect(result.options.some((o) => o.path === "consortium")).toBe(false);
  });

  it("grava o evento de uso sem valor nem dado pessoal", async () => {
    const user = await withGoal();
    const result = await compare(user);
    const event = await t.prisma.usageEvent.findFirst({
      where: { name: "plan_generated" },
      orderBy: { id: "desc" },
    });
    expect(event?.properties).toEqual({ kind: "car", options: result.options.length });
    expect(result.motorVersion).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("plano escolhido (RF-CMP-08)", () => {
  interface Plan {
    id: string;
    path: string;
    chosenAt: string;
    motorVersion: string;
    inputs: Record<string, unknown>;
    today: string;
    goal: { target: number; saved: number };
    surplusAvailable: number;
    option: Option;
  }

  const choose = async (user: TestUser, body: Record<string, unknown>, key?: string) => {
    const req = user.post("/v1/plan");
    if (key) req.set("Idempotency-Key", key);
    return req.send(body);
  };

  it("sem plano, o GET devolve null", async () => {
    const user = await withGoal();
    const res = await user.get("/v1/plan");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ plan: null });
  });

  it("guarda a opção que a API recalculou, com as premissas e a versão do motor", async () => {
    const user = await withGoal();
    const inputs = { termMonths: 48, downPayment: 1_500_000 };
    const result = await compare(user, inputs);
    const sac = find(result, "financing_sac");

    const res = await choose(user, { path: "financing_sac", partnerId: sac.partner!.id, inputs });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const plan = res.body as Plan;
    expect(plan).toMatchObject({
      path: "financing_sac",
      motorVersion: result.motorVersion,
      inputs,
      today: result.today,
      goal: { target: price, saved },
      surplusAvailable: result.surplus.available,
    });
    expect(plan.option).toEqual(sac);
    expect((await user.get("/v1/plan")).body.plan).toEqual(plan);

    const event = await t.prisma.usageEvent.findFirst({
      where: { name: "plan_chosen" },
      orderBy: { id: "desc" },
    });
    expect(event?.properties).toEqual({ path: "financing_sac", previous: "none" });
  });

  it("trocar de caminho guarda o anterior e conta a troca", async () => {
    const user = await withGoal();
    const result = await compare(user);
    const consortium = find(result, "consortium");
    const first = await choose(user, { path: "consortium", partnerId: consortium.partner!.id });
    expect(first.status).toBe(201);
    const second = await choose(user, { path: "savings" });
    expect(second.status, JSON.stringify(second.body)).toBe(201);

    expect((await user.get("/v1/plan")).body.plan).toMatchObject({ path: "savings" });
    const rows = await t.prisma.plan.findMany({
      where: { id: { in: [first.body.id, second.body.id] } },
      orderBy: { chosenAt: "asc" },
    });
    expect(rows.map((r) => [r.path, r.replacedAt !== null])).toEqual([
      ["consortium", true],
      ["savings", false],
    ]);
    const event = await t.prisma.usageEvent.findFirst({
      where: { name: "plan_chosen" },
      orderBy: { id: "desc" },
    });
    expect(event?.properties).toEqual({ path: "savings", previous: "consortium" });
  });

  it("clique duplo com a mesma chave não cria dois planos", async () => {
    const user = await withGoal();
    const a = await choose(user, { path: "savings" }, "plano-duplo-0001");
    const b = await choose(user, { path: "savings" }, "plano-duplo-0001");
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers["idempotent-replayed"]).toBe("true");
    expect(b.body).toEqual(a.body);
    const goal = (await user.get("/v1/goal")).body.goal as { id: string };
    expect(await t.prisma.plan.count({ where: { goalId: goal.id } })).toBe(1);
  });

  it("recusa caminho que não sai do comparador com essas premissas", async () => {
    const user = await withGoal();
    // Sem lance, não há "consórcio com lance".
    const consortiumId = (
      await t.prisma.partner.findFirstOrThrow({ where: { kind: "consortium" } })
    ).id;
    const noBid = await choose(user, { path: "consortium_bid", partnerId: consortiumId });
    expect(noBid.status).toBe(422);
    expect(noBid.body.code).toBe("option_unavailable");
    // Parceiro errado para o caminho, e "juntar" com parceiro.
    expect((await choose(user, { path: "financing_price", partnerId: consortiumId })).status).toBe(
      422,
    );
    expect((await choose(user, { path: "savings", partnerId: consortiumId })).status).toBe(422);
    expect((await user.get("/v1/plan")).body.plan).toBeNull();
  });

  it("sem meta não escolhe, e apagar a meta apaga os planos", async () => {
    const lone = await t.signIn("bia");
    expect((await choose(lone, { path: "savings" })).status).toBe(404);

    const user = await withGoal();
    expect((await choose(user, { path: "savings" })).status).toBe(201);
    expect((await user.del("/v1/goal")).status).toBe(204);
    expect((await user.get("/v1/plan")).body.plan).toBeNull();
  });
});
