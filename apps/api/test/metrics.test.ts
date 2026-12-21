import { readFileSync } from "node:fs";
import path from "node:path";

import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ACTIVITY_MARKS_CLEANUP_JOB,
  ActivityMarksCleanupService,
} from "../src/analytics/activity-marks-cleanup.service";
import { ActivityService } from "../src/analytics/activity.service";
import { cohortOf, mondayOf, weekSince } from "../src/analytics/cohort";
import { UsageEventsService } from "../src/analytics/usage-events.service";
import { grantAdmin } from "../src/admin/manage-admins";
import { totpCode, totpStep } from "../src/admin/totp";
import { todayInSaoPaulo } from "../src/common/civil-date";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { MetricsService } from "../src/metrics/metrics.service";
import { loadPartners } from "../src/partners/load-partners";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { freshIp, startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Métricas das hipóteses (M7-05, RF-ADM-02, RNF-OPE-05). "Pessoa comum não acessa" também está em
// ownership.test.ts. Só contas fictícias.

let t: TestApp;
const cipher = FieldCipher.fromEnv(readEnv());

beforeAll(async () => {
  t = await startTestApp();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await t.prisma.partner.deleteMany();
  await t.close();
});

const post = (url: string, cookie = "") =>
  t
    .http()
    .post(url)
    .set("X-Requested-With", "rumo")
    .set("X-Forwarded-For", freshIp())
    .set("Cookie", cookie);
const cookieOf = (res: request.Response) =>
  ((res.headers["set-cookie"] as unknown as string[] | undefined) ?? [])
    .find((c) => c.startsWith("rumo_admin="))!
    .split(";")[0]!;

/** Admin com o papel dado pelo script e o segundo fator confirmado. */
async function adminCookie(): Promise<string> {
  const user = await t.signIn("metricas-admin");
  const setupCode = await grantAdmin(t.prisma, cipher, user.email);
  await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
  expect((await post("/v1/auth/code").send({ email: user.email })).status).toBe(202);
  const login = await post("/v1/admin/login").send({
    email: user.email,
    code: t.mailer.lastCodeFor(user.email),
  });
  const pending = cookieOf(login);
  const setup = await post("/v1/admin/second-factor/setup", pending).send({ setupCode });
  const code = totpCode(setup.body.secret as string, totpStep());
  const confirm = await post("/v1/admin/second-factor/confirm", pending).send({ code });
  expect(confirm.status).toBe(204);
  return cookieOf(confirm);
}

/** Os eventos de uso que saíram durante `run`, com nome e propriedades. */
async function eventsDuring(run: () => Promise<unknown>) {
  const track = vi.spyOn(t.app.get(UsageEventsService), "track");
  await run();
  const events = track.mock.calls.map(([name, properties]) => ({ name, properties }));
  track.mockRestore();
  return events;
}
const named = (events: { name: string }[], ...names: string[]) =>
  events.filter((e) => names.includes(e.name));

const signedUpAt = async (user: TestUser) =>
  (await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).createdAt;

describe("turma e semana desde o cadastro", () => {
  it("turma é a segunda-feira da semana em São Paulo", () => {
    expect(mondayOf("2026-12-14")).toBe("2026-12-14"); // segunda
    expect(mondayOf("2026-12-20")).toBe("2026-12-14"); // domingo
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
    // Domingo, 23h30 em São Paulo, já é segunda em UTC: a turma ainda é a semana do domingo.
    expect(cohortOf(new Date("2026-12-21T02:30:00Z"))).toBe("2026-12-14");
  });

  it("dias 0 a 6 são a semana 1 e dias 21 a 27 a semana 4", () => {
    const start = new Date("2026-12-01T12:00:00Z");
    const at = (days: number) => new Date(start.getTime() + days * 86_400_000);
    expect(weekSince(start, at(0))).toBe(1);
    expect(weekSince(start, at(6.9))).toBe(1);
    expect(weekSince(start, at(21))).toBe(4);
    expect(weekSince(start, at(27.9))).toBe(4);
    expect(weekSince(start, at(28))).toBe(5);
  });
});

describe("quem está ativo", () => {
  it("uma ação no app conta a pessoa uma vez na semana e no mês, sem dizer quem", async () => {
    const ana = await t.signIn("metricas-ativa");
    const cohort = cohortOf(await signedUpAt(ana));
    const month = todayInSaoPaulo().slice(0, 7);

    const first = await eventsDuring(() =>
      ana.post("/v1/accounts").send({ kind: "checking", name: "Conta 1", openingBalance: 0 }),
    );
    expect(named(first, "active_week", "active_month")).toEqual([
      { name: "active_month", properties: { month } },
      { name: "active_week", properties: { cohort, week: 1 } },
    ]);
    const marks = await t.prisma.activityMark.findMany({ where: { userId: ana.id } });
    expect(marks.map((m) => m.mark).sort()).toEqual([`month:${month}`, "week:1"]);

    const again = await eventsDuring(() =>
      ana.post("/v1/accounts").send({ kind: "checking", name: "Conta 2", openingBalance: 0 }),
    );
    expect(named(again, "active_week", "active_month")).toEqual([]);
  });

  it("só ler, entrar e pedido que deu erro não contam", async () => {
    const bia = await t.signIn("metricas-so-le");
    const events = await eventsDuring(async () => {
      await bia.get("/v1/accounts");
      await bia.post("/v1/accounts").send({ kind: "checking" }); // 400
      await bia.post("/v1/auth/logout");
    });
    expect(named(events, "active_week", "active_month")).toEqual([]);
    expect(await t.prisma.activityMark.count({ where: { userId: bia.id } })).toBe(0);
  });

  it("na semana 4 desde o cadastro, a ação conta para a semana 4", async () => {
    const cris = await t.signIn("metricas-semana4");
    const createdAt = await signedUpAt(cris);
    const later = new Date(createdAt.getTime() + 22 * 86_400_000);
    const events = await eventsDuring(() => t.app.get(ActivityService).markActive(cris.id, later));
    expect(named(events, "active_week")).toEqual([
      { name: "active_week", properties: { cohort: cohortOf(createdAt), week: 4 } },
    ]);
  });

  it("depois da semana 8, só o mês conta", async () => {
    const duda = await t.signIn("metricas-semana9");
    const later = new Date((await signedUpAt(duda)).getTime() + 60 * 86_400_000);
    const events = await eventsDuring(() => t.app.get(ActivityService).markActive(duda.id, later));
    expect(events.map((e) => e.name)).toEqual(["active_month"]);
  });

  it("o agendador apaga as marcas de semana e de mês que já fecharam", async () => {
    const fabi = await t.signIn("metricas-limpeza");
    const createdAt = await signedUpAt(fabi);
    const day = (days: number) => new Date(createdAt.getTime() + days * 86_400_000);
    await t.prisma.activityMark.createMany({
      data: ["week:1", "week:2", "week:8", "month:2000-01", "diagnosis", "plan", "path_change"].map(
        (mark) => ({ userId: fabi.id, mark }),
      ),
    });
    const marksOf = async () =>
      (await t.prisma.activityMark.findMany({ where: { userId: fabi.id } }))
        .map((m) => m.mark)
        .sort();
    const cleanup = t.app.get(ActivityMarksCleanupService);

    // Dia 10: a semana 1 acabou, a 2 ainda está aberta.
    await cleanup.run(day(10));
    expect(await marksOf()).toEqual(["diagnosis", "path_change", "plan", "week:2", "week:8"]);

    // Dia 56: a semana 8 acabou. O mês corrente fica até o mês virar.
    const month = `month:${todayInSaoPaulo(day(56)).slice(0, 7)}`;
    await t.prisma.activityMark.create({ data: { userId: fabi.id, mark: month } });
    await cleanup.run(day(56));
    expect(await marksOf()).toEqual(["diagnosis", "path_change", "plan", month].sort());

    // Rodar de novo não apaga mais nada, e o marco segue contando uma vez só.
    expect(await cleanup.run(day(56))).toEqual({ weeks: 0, months: 0 });
    const events = await eventsDuring(() =>
      t.app.get(ActivityService).markFirst(fabi.id, "diagnosis", day(56)),
    );
    expect(named(events, "first_diagnosis")).toEqual([]);
    expect(await t.app.get(SchedulerService).runNow(ACTIVITY_MARKS_CLEANUP_JOB)).toBe(true);
  });

  it("falha na métrica não derruba o pedido da pessoa", async () => {
    const edu = await t.signIn("metricas-falha");
    vi.spyOn(t.app.get(UsageEventsService), "track").mockRejectedValue(new Error("banco fora"));
    const res = await edu
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 0 });
    expect(res.status).toBe(201);
  });
});

describe("marcos de uma vez por pessoa", () => {
  it("o diagnóstico conta só da primeira vez, com a turma e os dias desde o cadastro", async () => {
    const fabi = await t.signIn("metricas-diagnostico");
    const account = await fabi
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Conta", openingBalance: 0 });
    const body = {
      goal: "car",
      durationSeconds: 120,
      accountId: account.body.id,
      incomes: [{ amount: 300_000, dayOfMonth: 5 }],
      fixedExpenses: [],
      debts: [],
    };
    const first = await eventsDuring(() => fabi.post("/v1/diagnosis").send(body));
    expect(named(first, "first_diagnosis")).toEqual([
      {
        name: "first_diagnosis",
        properties: { cohort: cohortOf(await signedUpAt(fabi)), days: 0 },
      },
    ]);
    const again = await eventsDuring(() => fabi.post("/v1/diagnosis").send(body));
    expect(named(again, "diagnosis_completed")).toHaveLength(1);
    expect(named(again, "first_diagnosis")).toEqual([]);
  });

  it("primeiro plano e primeira troca de caminho contam uma vez cada", async () => {
    const file = path.resolve(__dirname, "../prisma/data/partners.test.json");
    await t.prisma.partner.deleteMany();
    await loadPartners(t.prisma, JSON.parse(readFileSync(file, "utf8")), {
      production: false,
      today: "2026-12-01",
    });
    const gabi = await t.signIn("metricas-plano");
    const goal = await gabi
      .post("/v1/goal")
      .send({ kind: "car", target: 5_000_000, desiredMonth: todayInSaoPaulo().slice(0, 7) });
    expect(goal.status).toBe(201);
    const compare = await gabi.post("/v1/plan/compare").send({});
    expect(compare.status, JSON.stringify(compare.body)).toBe(200);
    const options = compare.body.options as { path: string; partner: { id: string } | null }[];
    const consortium = options.find((o) => o.path === "consortium")!;
    const financing = options.find((o) => o.path.startsWith("financing_"))!;
    const choose = async (option: { path: string; partner: { id: string } | null }) => {
      const res = await gabi
        .post("/v1/plan")
        .send({ path: option.path, partnerId: option.partner?.id });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    };

    const cohort = cohortOf(await signedUpAt(gabi));
    const milestones = (events: { name: string }[]) =>
      named(events, "first_plan", "first_path_change");

    const first = await eventsDuring(() => choose(consortium));
    expect(milestones(first)).toEqual([{ name: "first_plan", properties: { cohort, days: 0 } }]);
    // Escolher o mesmo caminho de novo não é troca.
    expect(milestones(await eventsDuring(() => choose(consortium)))).toEqual([]);
    const change = await eventsDuring(() => choose(financing));
    expect(milestones(change)).toEqual([
      { name: "first_path_change", properties: { cohort, days: 0 } },
    ]);
    expect(milestones(await eventsDuring(() => choose(consortium)))).toEqual([]);
  });
});

describe("relatório do painel", () => {
  const cohortA = "2025-02-03";
  const cohortB = "2025-02-10";
  /** Uma terça às 15h em São Paulo, `days` depois da segunda-feira dada. */
  const on = (monday: string, days = 1) =>
    new Date(new Date(`${monday}T18:00:00Z`).getTime() + days * 86_400_000);

  beforeAll(async () => {
    const rows: { name: string; occurredAt: Date; properties: object }[] = [];
    const add = (count: number, name: string, occurredAt: Date, properties: object = {}) => {
      for (let i = 0; i < count; i++) rows.push({ name, occurredAt, properties });
    };
    // Turma A: 40 cadastros, 26 diagnósticos em 7 dias e 2 depois, 10 ativos na semana 4,
    // 20 com plano e 6 trocas de caminho.
    add(40, "signup_completed", on(cohortA));
    add(26, "first_diagnosis", on(cohortA, 2), { cohort: cohortA, days: 1 });
    add(2, "first_diagnosis", on(cohortA, 12), { cohort: cohortA, days: 11 });
    add(10, "active_week", on(cohortA, 23), { cohort: cohortA, week: 4 });
    add(30, "active_week", on(cohortA, 2), { cohort: cohortA, week: 1 });
    add(20, "first_plan", on(cohortA, 3), { cohort: cohortA, days: 2 });
    add(6, "first_path_change", on(cohortA, 10), { cohort: cohortA, days: 9 });
    // Turma B: só 10 cadastros, pouco para mostrar taxa.
    add(10, "signup_completed", on(cohortB));
    add(8, "first_diagnosis", on(cohortB, 1), { cohort: cohortB, days: 0 });
    // Fevereiro de 2025: 100 ativos, 7 cliques no Premium, 5 pedidos, 1 contrato e 1 pedido que só andou.
    add(100, "active_month", on(cohortA, 2), { month: "2025-02" });
    // Os três planos da D-19 somam no mesmo número: cada pessoa conta uma vez, qualquer que seja o plano.
    add(4, "premium_interest", on(cohortA, 4), { plan: "standard", priceCents: 2000 });
    add(2, "premium_interest", on(cohortA, 4), { plan: "ai", priceCents: 3000 });
    add(1, "premium_interest", on(cohortA, 4), { plan: "ai_pair", priceCents: 4000 });
    add(5, "partner_lead_sent", on(cohortA, 5), { path: "consortium" });
    add(1, "partner_lead_status_changed", on(cohortB, 2), { from: "sent", to: "contracted" });
    add(1, "partner_lead_status_changed", on(cohortB, 2), { from: "sent", to: "in_conversation" });
    await t.prisma.usageEvent.createMany({ data: rows });
  });

  const report = () =>
    t.app.get(MetricsService).report({ cohorts: 5, months: 2 }, new Date("2025-03-12T15:00:00Z"));

  it("soma as turmas pela semana do cadastro, com taxa só a partir de 30 pessoas", async () => {
    const { cohorts, minPeople } = await report();
    expect(minPeople).toBe(30);
    expect(cohorts.map((c) => c.cohort)).toEqual([
      "2025-03-10",
      "2025-03-03",
      "2025-02-24",
      "2025-02-17",
      "2025-02-10",
    ]);
    // A turma A ficou de fora das 5 semanas pedidas.
    const b = cohorts.find((c) => c.cohort === cohortB)!;
    expect(b.signups).toBe(10);
    expect(b.diagnosisIn7Days).toEqual({ count: 8, rate: null, target: 0.6, final: true });

    const all = await t.app
      .get(MetricsService)
      .report({ cohorts: 6, months: 2 }, new Date("2025-03-12T15:00:00Z"));
    const a = all.cohorts.find((c) => c.cohort === cohortA)!;
    expect(a).toEqual({
      cohort: cohortA,
      signups: 40,
      diagnosisIn7Days: { count: 26, rate: 0.65, target: 0.6, final: true },
      activeInWeek4: { count: 10, rate: 0.25, target: 0.25, final: true },
      pathChange: { count: 6, rate: null, target: 0.25, planners: 20 },
    });
    // A turma B ainda não terminou a semana 4 em 12 de março.
    expect(all.cohorts.find((c) => c.cohort === cohortB)!.activeInWeek4.final).toBe(false);
  });

  it("soma os meses: ativos, Premium, pedidos e contratos", async () => {
    const { months } = await report();
    expect(months.map((m) => m.month)).toEqual(["2025-03", "2025-02"]);
    expect(months[0]).toMatchObject({ month: "2025-03", final: false, active: 0, contracts: 0 });
    expect(months[1]).toEqual({
      month: "2025-02",
      final: true,
      active: 100,
      premiumClicks: { count: 7, rate: 0.07, target: 0.05 },
      leadsSent: 5,
      contracts: 1,
      contractsPerPlan: { count: 1, rate: null, target: 0.02, plans: 20 },
      contractsPerActive: { count: 1, rate: 0.01, target: 0.005 },
    });
  });

  it("o painel lê o relatório; não traz e-mail, nome nem id de pessoa", async () => {
    const cookie = await adminCookie();
    const res = await t.http().get("/v1/admin/metrics?cohorts=2&months=1").set("Cookie", cookie);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.cohorts).toHaveLength(2);
    expect(res.body.months).toHaveLength(1);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/@|[0-9a-f]{8}-[0-9a-f]{4}-/i);

    const bad = await t.http().get("/v1/admin/metrics?cohorts=0").set("Cookie", cookie);
    expect(bad.status).toBe(400);
  });

  it("pessoa comum, mesmo logada no app, não vê as métricas", async () => {
    const hugo = await t.signIn("metricas-comum");
    const res = await hugo.get("/v1/admin/metrics");
    expect({ status: res.status, code: res.body.code }).toEqual({
      status: 401,
      code: "unauthenticated",
    });
  });
});
