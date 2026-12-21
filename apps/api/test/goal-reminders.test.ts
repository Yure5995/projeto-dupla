import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { civilDateToDb, todayInSaoPaulo } from "../src/common/civil-date";
import { MAIL_TEXTS } from "../src/mail/mail.texts";
import { MailDeliveryError } from "../src/mail/mailer";
import { GOAL_REMINDERS_JOB, GoalRemindersService } from "../src/reminders/goal-reminders.service";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Lembrete de aporte da meta (M6-06, RF-LEM-02 e 03). As rodadas são em meses longe no futuro; a meta é
// criada hoje, então já existe nesses meses. A conferência é sempre pelo e-mail da pessoa do teste.

let t: TestApp;
let service: GoalRemindersService;

beforeAll(async () => {
  t = await startTestApp();
  service = t.app.get(GoalRemindersService);
});
afterAll(async () => {
  await t.close();
});

/** Meio-dia em São Paulo (UTC-3) do dia dado. */
const noon = (date: string) => new Date(`${date}T15:00:00Z`);

/** Pessoa com uma meta de carro de R$ 60.000,00 e R$ 1.000,00 já guardados. */
async function withGoal(label: string, body: Record<string, unknown> = {}) {
  const user = await t.signIn(label);
  const desiredMonth = `${Number(todayInSaoPaulo().slice(0, 4)) + 2}-01`;
  const res = await user
    .post("/v1/goal")
    .send({ kind: "car", target: 6_000_000, initial: 100_000, desiredMonth, ...body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return { user, goalId: res.body.id as string };
}

/** Aporte gravado direto no banco: a rota só aceita datas até hoje. */
const contribute = (goalId: string, date: string, amount: number) =>
  t.prisma.goalContribution.create({
    data: { goalId, date: civilDateToDb(date), amount: BigInt(amount) },
  });

const remindersTo = (user: TestUser) => t.mailer.goalReminders.filter((m) => m.to === user.email);

describe("lembrete de aporte da meta", () => {
  it("a partir do dia 10, lembra uma vez por mês a meta sem aporte no mês", async () => {
    const { user } = await withGoal("aporte-mes");

    // Dia 9: ainda não.
    await service.run(noon("2041-03-09"));
    expect(remindersTo(user)).toEqual([]);

    await service.run(noon("2041-03-10"));
    expect(remindersTo(user)).toEqual([{ to: user.email }]);

    // No mesmo mês, nunca de novo.
    await service.run(noon("2041-03-10"));
    await service.run(noon("2041-03-25"));
    expect(remindersTo(user)).toHaveLength(1);

    // No mês seguinte, lembra outra vez.
    await service.run(noon("2041-04-12"));
    expect(remindersTo(user)).toHaveLength(2);
  });

  it("aporte no mês não lembra; aporte só no mês anterior lembra", async () => {
    const { user, goalId } = await withGoal("aporte-feito");
    await contribute(goalId, "2042-05-02", 50_000);
    await service.run(noon("2042-05-15"));
    expect(remindersTo(user)).toEqual([]);

    await service.run(noon("2042-06-15"));
    expect(remindersTo(user)).toEqual([{ to: user.email }]);
  });

  it("meta já alcançada e meta criada neste mês não são lembradas", async () => {
    const { user: done, goalId } = await withGoal("aporte-alcancada", {
      target: 200_000,
      initial: 150_000,
    });
    await contribute(goalId, "2043-01-05", 50_000);
    await service.run(noon("2043-02-15"));
    expect(remindersTo(done)).toEqual([]);

    // Criada hoje: o que estava guardado já entrou nela, então este mês não tem aporte pendente.
    const { user: fresh } = await withGoal("aporte-nova");
    await service.run(noon(todayInSaoPaulo()));
    expect(remindersTo(fresh)).toEqual([]);
  });

  it("segue a preferência de cada pessoa do espaço: desligado não manda, e cada uma no seu horário", async () => {
    const { user: ana } = await withGoal("aporte-preferencia");
    const bia = await t.signIn("aporte-preferencia");
    const caio = await t.signIn("aporte-preferencia");
    // Bia e Caio entram no espaço da Ana pelo banco: o convite de espaço ainda não existe.
    const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: ana.id } });
    await t.prisma.spaceMember.createMany({
      data: [
        { spaceId, userId: bia.id, role: "member" },
        { spaceId, userId: caio.id, role: "member" },
      ],
    });
    const url = "/v1/me/reminders/goal_contribution";
    expect((await ana.patch(url).send({ version: 1, enabled: false })).status).toBe(200);
    expect((await bia.patch(url).send({ version: 1, hour: 18 })).status).toBe(200);

    // Meio-dia: só o Caio, no padrão das 8h.
    await service.run(noon("2044-07-20"));
    expect(remindersTo(caio)).toEqual([{ to: caio.email }]);
    expect(remindersTo(bia)).toEqual([]);

    // 18h em São Paulo: a Bia recebe, o Caio não recebe de novo e a Ana, desligada, nunca.
    await service.run(new Date("2044-07-20T21:00:00Z"));
    expect(remindersTo(bia)).toEqual([{ to: bia.email }]);
    expect(remindersTo(caio)).toHaveLength(1);
    expect(remindersTo(ana)).toEqual([]);
  });

  it("falha de envio aparece nas preferências, tenta de novo na próxima rodada e some quando dá certo", async () => {
    const { user } = await withGoal("aporte-falha");
    const send = vi
      .spyOn(t.mailer, "sendGoalReminder")
      .mockRejectedValue(new MailDeliveryError(500, "internal_server_error"));

    const failedAt = noon("2045-09-15");
    const first = await service.run(failedAt);
    expect(first.failed).toBeGreaterThanOrEqual(1);
    expect(remindersTo(user)).toEqual([]);

    const items = (await user.get("/v1/me/reminders")).body.items as Record<string, unknown>[];
    expect(items[1]).toMatchObject({
      kind: "goal_contribution",
      lastFailureAt: failedAt.toISOString(),
    });
    // A falha é só deste lembrete.
    expect(items[0]).not.toHaveProperty("lastFailureAt");
    // Salvar a preferência continua mostrando a falha.
    const saved = await user
      .patch("/v1/me/reminders/goal_contribution")
      .send({ version: 1, hour: 9 });
    expect(saved.body).toMatchObject({ hour: 9, lastFailureAt: failedAt.toISOString() });

    send.mockRestore();
    await service.run(new Date("2045-09-15T16:00:00Z"));
    expect(remindersTo(user)).toEqual([{ to: user.email }]);
    const after = (await user.get("/v1/me/reminders")).body.items as Record<string, unknown>[];
    expect(after[1]).not.toHaveProperty("lastFailureAt");
  });

  it("o e-mail não leva valor, só o convite para abrir o app", () => {
    expect(MAIL_TEXTS.goalReminder.text()).toBe(
      "O aporte da sua meta deste mês ainda não foi registrado no Rumo.\n\nAbra o app para registrar o aporte e ver como está o progresso.",
    );
  });

  it("está registrada no agendador", async () => {
    expect(await t.app.get(SchedulerService).runNow(GOAL_REMINDERS_JOB)).toBe(true);
  });
});
