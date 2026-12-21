import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { MAIL_TEXTS } from "../src/mail/mail.texts";
import { MailDeliveryError } from "../src/mail/mailer";
import { BILL_REMINDERS_JOB, BillRemindersService } from "../src/reminders/bill-reminders.service";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Lembrete de conta a vencer (M3-14, RF-LEM-01). Datas longe no futuro para não cruzar com os
// lançamentos dos outros testes; a conferência é sempre pelo e-mail da pessoa do teste.

let t: TestApp;
let service: BillRemindersService;

beforeAll(async () => {
  t = await startTestApp();
  service = t.app.get(BillRemindersService);
});
afterAll(async () => {
  await t.close();
});

/** Meio-dia em São Paulo (UTC-3) do dia dado. */
const noon = (date: string) => new Date(`${date}T15:00:00Z`);

async function person(label: string) {
  const user = await t.signIn(label);
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Conta", openingBalance: 0 });
  expect(account.status).toBe(201);
  const entry = async (body: Record<string, unknown>) => {
    const res = await user.post("/v1/entries").send({ accountId: account.body.id, ...body });
    expect(res.status).toBe(201);
    return res.body as { id: string; version: number };
  };
  return { user, entry };
}

const remindersTo = (user: TestUser) => t.mailer.billReminders.filter((m) => m.to === user.email);

describe("lembrete de conta a vencer", () => {
  it("junta num e-mail só as despesas a pagar que vencem hoje e amanhã, e não manda de novo", async () => {
    const { user, entry } = await person("lembrete-junta");
    await entry({ kind: "expense", amount: 5_000, date: "2031-03-10", paid: false });
    await entry({
      kind: "expense",
      amount: 7_000,
      date: "2031-03-01",
      dueOn: "2031-03-11",
      paid: false,
    });
    // Fora: depois de amanhã, paga, entrada a receber e vencida antes de hoje.
    await entry({ kind: "expense", amount: 1_000, date: "2031-03-12", paid: false });
    await entry({ kind: "expense", amount: 1_000, date: "2031-03-10", paid: true });
    await entry({ kind: "income", amount: 1_000, date: "2031-03-10", paid: false });
    await entry({ kind: "expense", amount: 1_000, date: "2031-03-09", paid: false });

    await service.run(noon("2031-03-10"));
    expect(remindersTo(user)).toEqual([{ to: user.email, count: 2 }]);

    await service.run(noon("2031-03-10"));
    expect(remindersTo(user)).toHaveLength(1);

    // No dia seguinte, a de amanhã já foi lembrada e a de depois de amanhã entra.
    await service.run(noon("2031-03-11"));
    expect(remindersTo(user)).toEqual([
      { to: user.email, count: 2 },
      { to: user.email, count: 1 },
    ]);
  });

  it("não manda de madrugada", async () => {
    const { user, entry } = await person("lembrete-madrugada");
    await entry({ kind: "expense", amount: 5_000, date: "2032-05-20", paid: false });
    // 05:00 em São Paulo.
    await service.run(new Date("2032-05-20T08:00:00Z"));
    expect(remindersTo(user)).toEqual([]);
    await service.run(noon("2032-05-20"));
    expect(remindersTo(user)).toEqual([{ to: user.email, count: 1 }]);
  });

  it("conta apagada não é lembrada", async () => {
    const { user, entry } = await person("lembrete-apagada");
    const gone = await entry({
      kind: "expense",
      amount: 9_999,
      date: "2033-07-01",
      paid: false,
      description: "Aluguel",
    });
    expect((await user.del(`/v1/entries/${gone.id}`)).status).toBe(204);
    await service.run(noon("2033-07-01"));
    expect(remindersTo(user)).toEqual([]);
  });

  it("se o envio falhar, tenta de novo na próxima rodada", async () => {
    const { user, entry } = await person("lembrete-falha");
    await entry({ kind: "expense", amount: 5_000, date: "2034-09-15", paid: false });
    const send = vi
      .spyOn(t.mailer, "sendBillReminder")
      .mockRejectedValueOnce(new MailDeliveryError(500, "internal_server_error"));

    const first = await service.run(noon("2034-09-15"));
    expect(first.failed).toBeGreaterThanOrEqual(1);
    expect(remindersTo(user)).toEqual([]);
    // A falha aparece nas preferências (M6-06).
    const failed = (await user.get("/v1/me/reminders")).body.items[0];
    expect(failed).toMatchObject({ kind: "bill", lastFailureAt: noon("2034-09-15").toISOString() });

    send.mockRestore();
    await service.run(noon("2034-09-15"));
    expect(remindersTo(user)).toEqual([{ to: user.email, count: 1 }]);
    expect((await user.get("/v1/me/reminders")).body.items[0]).not.toHaveProperty("lastFailureAt");
  });

  it("segue a preferência de cada pessoa: desligado não manda, e cada uma recebe no próprio horário", async () => {
    const { user: ana, entry } = await person("lembrete-preferencia");
    const bia = await t.signIn("lembrete-preferencia");
    const caio = await t.signIn("lembrete-preferencia");
    // Bia e Caio entram no espaço da Ana pelo banco: o convite de espaço ainda não existe.
    const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: ana.id } });
    await t.prisma.spaceMember.createMany({
      data: [
        { spaceId, userId: bia.id, role: "member" },
        { spaceId, userId: caio.id, role: "member" },
      ],
    });
    await entry({ kind: "expense", amount: 5_000, date: "2035-11-20", paid: false });

    expect(
      (await ana.patch("/v1/me/reminders/bill").send({ version: 1, enabled: false })).status,
    ).toBe(200);
    expect((await bia.patch("/v1/me/reminders/bill").send({ version: 1, hour: 18 })).status).toBe(
      200,
    );

    // Meio-dia: só o Caio, no padrão das 8h.
    await service.run(noon("2035-11-20"));
    expect(remindersTo(caio)).toEqual([{ to: caio.email, count: 1 }]);
    expect(remindersTo(bia)).toEqual([]);

    // 18h em São Paulo: a Bia recebe, o Caio não recebe de novo e a Ana, desligada, nunca.
    await service.run(new Date("2035-11-20T21:00:00Z"));
    expect(remindersTo(bia)).toEqual([{ to: bia.email, count: 1 }]);
    expect(remindersTo(caio)).toHaveLength(1);
    expect(remindersTo(ana)).toEqual([]);
  });

  it("o e-mail não leva valor nem descrição", () => {
    expect(MAIL_TEXTS.billReminder.text(2)).toBe(
      "Você tem 2 contas que vencem hoje ou amanhã.\n\nAbra o Rumo para ver quais são e marcar como pagas.",
    );
  });

  it("está registrada no agendador", async () => {
    expect(await t.app.get(SchedulerService).runNow(BILL_REMINDERS_JOB)).toBe(true);
  });
});
