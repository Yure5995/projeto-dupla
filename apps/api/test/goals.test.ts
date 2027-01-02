import { ContributionResult, CurrentGoal, GoalContributionList } from "@rumo/tipos";
import type { ContributionJson, GoalJson as Goal } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addMonthsCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Meta e aportes na API (M4-09, RF-MET-01 a 03). "Outro usuário não acessa" fica no ownership.test.ts.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

const today = () => todayInSaoPaulo();
const monthFrom = (months: number) =>
  addMonthsCivil(`${today().slice(0, 7)}-01`, months).slice(0, 7);
const dayFrom = (months: number) => addMonthsCivil(`${today().slice(0, 7)}-10`, months);

const newGoal = async (user: TestUser, body: Record<string, unknown> = {}) => {
  const res = await user
    .post("/v1/goal")
    .send({ kind: "car", target: 6_000_000, desiredMonth: monthFrom(24), ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as Goal;
};

const contribute = async (user: TestUser, date: string, amount: number) => {
  const res = await user.post("/v1/goal/contributions").send({ date, amount });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body as { contribution: ContributionJson; goal: Goal };
};

describe("meta (RF-MET-01 a 03)", () => {
  it("sem meta, o GET devolve null", async () => {
    const user = await t.signIn("ana");
    const res = await user.get("/v1/goal");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ goal: null });
  });

  it("cria a meta e devolve o progresso do motor", async () => {
    const user = await t.signIn("ana");
    const goal = await newGoal(user, { initial: 1_000_000 });
    expect(goal).toMatchObject({
      kind: "car",
      target: 6_000_000,
      initial: 1_000_000,
      desiredMonth: monthFrom(24),
      version: 1,
      today: today(),
      progress: { saved: 1_000_000, remaining: 5_000_000, progress: 1_666, status: "noPace" },
    });
    const current = (await user.get("/v1/goal")).body;
    expect(current.goal).toEqual(goal);
    // A resposta tem os campos do contrato, nem mais nem menos (RNF-API-07).
    expect(CurrentGoal.parse(current)).toEqual(current);
    const event = await t.prisma.usageEvent.findFirst({
      where: { name: "goal_created" },
      orderBy: { id: "desc" },
    });
    expect(event?.properties).toEqual({ kind: "car", months: 24 });
  });

  it("uma meta só por espaço", async () => {
    const user = await t.signIn("ana");
    await newGoal(user);
    const again = await user
      .post("/v1/goal")
      .send({ kind: "real_estate", target: 1, desiredMonth: monthFrom(1) });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("already_exists");
  });

  it("recusa valor zero, tipo desconhecido, prazo passado ou longe demais", async () => {
    const user = await t.signIn("ana");
    const post = (body: Record<string, unknown>) =>
      user.post("/v1/goal").send({ kind: "car", target: 100, desiredMonth: monthFrom(1), ...body });
    expect((await post({ target: 0 })).status).toBe(400);
    expect((await post({ kind: "barco" })).status).toBe(400);
    expect((await post({ desiredMonth: "2027-13" })).status).toBe(400);
    expect((await post({ initial: -1 })).status).toBe(400);
    const past = await post({ desiredMonth: monthFrom(-1) });
    expect(past.status).toBe(400);
    expect(past.body.code).toBe("month_in_past");
    const far = await post({ desiredMonth: monthFrom(601) });
    expect(far.body.code).toBe("month_too_far");
    expect((await post({ desiredMonth: monthFrom(0) })).status).toBe(201);
  });

  it("muda a meta com a versão certa e recusa a versão velha", async () => {
    const user = await t.signIn("ana");
    const goal = await newGoal(user);
    const changed = await user
      .patch("/v1/goal")
      .send({ version: goal.version, kind: "motorcycle", target: 2_000_000 });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(changed.body).toMatchObject({
      kind: "motorcycle",
      target: 2_000_000,
      desiredMonth: goal.desiredMonth,
      version: 2,
    });
    const stale = await user.patch("/v1/goal").send({ version: goal.version, target: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");
    const past = await user.patch("/v1/goal").send({ version: 2, desiredMonth: monthFrom(-2) });
    expect(past.body.code).toBe("month_in_past");
  });

  it("mudar ou apagar sem meta dá 404", async () => {
    const user = await t.signIn("ana");
    expect((await user.patch("/v1/goal").send({ version: 1, target: 1 })).status).toBe(404);
    expect((await user.del("/v1/goal")).status).toBe(404);
    expect((await user.get("/v1/goal/contributions")).status).toBe(404);
    const contribution = await user
      .post("/v1/goal/contributions")
      .send({ date: today(), amount: 100 });
    expect(contribution.status).toBe(404);
  });

  it("registra aportes, lista do mais novo para o mais velho e recalcula o progresso", async () => {
    const user = await t.signIn("ana");
    await newGoal(user, { target: 1_000_000, desiredMonth: monthFrom(12) });
    await contribute(user, dayFrom(-3), 50_000);
    await contribute(user, dayFrom(-2), 50_000);
    const { contribution, goal } = await contribute(user, dayFrom(-1), 50_000);
    expect(contribution).toMatchObject({ date: dayFrom(-1), amount: 50_000 });
    // Três meses fechados de R$ 500: ritmo de R$ 500 por mês.
    expect(goal.progress).toMatchObject({
      saved: 150_000,
      remaining: 850_000,
      monthlyPace: 50_000,
    });
    const body = (await user.get("/v1/goal/contributions")).body;
    expect(GoalContributionList.parse(body)).toEqual(body);
    expect(ContributionResult.parse({ contribution, goal })).toEqual({ contribution, goal });
    const list = body.items as { date: string }[];
    expect(list.map((x) => x.date)).toEqual([dayFrom(-1), dayFrom(-2), dayFrom(-3)]);
  });

  it("recusa aporte zero ou com data depois de hoje", async () => {
    const user = await t.signIn("ana");
    await newGoal(user);
    const zero = await user.post("/v1/goal/contributions").send({ date: today(), amount: 0 });
    expect(zero.status).toBe(400);
    const future = await user
      .post("/v1/goal/contributions")
      .send({ date: addMonthsCivil(today(), 1), amount: 100 });
    expect(future.status).toBe(400);
    expect(future.body.code).toBe("future_date");
  });

  it("clique duplo com a mesma chave não duplica o aporte", async () => {
    const user = await t.signIn("ana");
    await newGoal(user);
    const send = () =>
      user
        .post("/v1/goal/contributions")
        .set("Idempotency-Key", "aporte-duplo-1")
        .send({ date: today(), amount: 10_000 });
    const first = await send();
    const second = await send();
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect((await user.get("/v1/goal/contributions")).body.items).toHaveLength(1);
  });

  it("apaga um aporte e apaga a meta com os aportes", async () => {
    const user = await t.signIn("ana");
    await newGoal(user);
    const { contribution } = await contribute(user, today(), 10_000);
    expect((await user.del(`/v1/goal/contributions/${contribution.id}`)).status).toBe(204);
    expect((await user.del(`/v1/goal/contributions/${contribution.id}`)).status).toBe(404);
    await contribute(user, today(), 20_000);
    expect((await user.del("/v1/goal")).status).toBe(204);
    expect((await user.get("/v1/goal")).body).toEqual({ goal: null });
    expect(await newGoal(user)).toMatchObject({ progress: { saved: 0 } });
  });
});
