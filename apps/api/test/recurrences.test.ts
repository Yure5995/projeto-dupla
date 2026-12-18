import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { addMonthsCivil, firstOfMonth, todayInSaoPaulo } from "../src/common/civil-date";
import { EntriesService } from "../src/entries/entries.service";
import { occurrencesBetween, splitRecurrence } from "../src/recurrences/recurrence-rule";
import { GENERATE_JOB, RecurrencesService } from "../src/recurrences/recurrences.service";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Contas recorrentes e agendador (M2-07: RF-LAN-06, RNF-DAD-08, RNF-DAD-13). "Outro usuário não
// acessa" fica no ownership.test.ts.

interface Entry {
  id: string;
  date: string;
  amount: number;
  paid: boolean;
  dueOn: string | null;
  recurrenceId: string | null;
  categoryId: string | null;
  version: number;
}

let t: TestApp;
const today = todayInSaoPaulo();
const horizon = addMonthsCivil(today, 3);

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
  return { user, accountId: account.body.id as string };
}

/** Aluguel de R$ 1.500,00, todo dia 1º, começando neste mês. */
const rent = (accountId: string, extra: Record<string, unknown> = {}) => ({
  kind: "expense",
  amount: 150_000,
  accountId,
  description: "Aluguel",
  frequency: "monthly",
  startDate: firstOfMonth(today),
  ...extra,
});

async function generated(recurrenceId: string): Promise<Entry[]> {
  const rows = await t.prisma.entry.findMany({
    where: { recurrenceId, deletedAt: null },
    include: { movements: true, categories: true },
    orderBy: { occurrenceDate: "asc" },
  });
  return rows.map((e) => ({
    id: e.id,
    date: e.date.toISOString().slice(0, 10),
    amount: Math.abs(Number(e.movements[0]!.amount)),
    paid: e.paid,
    dueOn: e.dueOn ? e.dueOn.toISOString().slice(0, 10) : null,
    recurrenceId: e.recurrenceId,
    categoryId: e.categories[0]?.categoryId ?? null,
    version: e.version,
  }));
}

const balanceOf = async (user: TestUser, accountId: string) =>
  ((await user.get("/v1/accounts")).body.items as { id: string; balance: number }[]).find(
    (a) => a.id === accountId,
  )!.balance;

describe("regra de recorrência (cópia da M1-04 do Oman)", () => {
  it("todo dia 31 cai no último dia dos meses curtos e volta para 31", () => {
    const rule = { frequency: "monthly" as const, interval: 1, startDate: "2027-01-31" };
    expect(occurrencesBetween(rule, "2027-01-01", "2027-05-31")).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
      "2027-05-31",
    ]);
    expect(
      occurrencesBetween({ ...rule, startDate: "2028-01-31" }, "2028-02-01", "2028-02-29"),
    ).toEqual(["2028-02-29"]);
  });

  it("'esta e as próximas' a partir de fevereiro continua no dia 31", () => {
    const { before, after } = splitRecurrence(
      { frequency: "monthly", interval: 1, startDate: "2027-01-31" },
      "2027-02-28",
    );
    expect(before).toMatchObject({ count: 1 });
    expect(occurrencesBetween(after, "2027-02-01", "2027-03-31")).toEqual([
      "2027-02-28",
      "2027-03-31",
    ]);
  });
});

describe("cadastrar conta recorrente (RF-LAN-06, RNF-DAD-08)", () => {
  it("gera os lançamentos a pagar até 3 meses à frente, sem mexer no saldo", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      kind: "expense",
      amount: 150_000,
      frequency: "monthly",
      interval: 1,
      startDate: firstOfMonth(today),
      isSubscription: false,
      version: 1,
    });

    const entries = await generated(res.body.id);
    const expected = occurrencesBetween(
      { frequency: "monthly", interval: 1, startDate: firstOfMonth(today) },
      firstOfMonth(today),
      horizon,
    );
    expect(entries.map((e) => e.date)).toEqual(expected);
    expect(entries).toHaveLength(4);
    for (const e of entries) {
      expect(e).toMatchObject({
        amount: 150_000,
        paid: false,
        dueOn: e.date,
        recurrenceId: res.body.id,
      });
    }
    expect(await balanceOf(user, accountId)).toBe(300_000);

    // Aparece na lista de lançamentos com a ligação para a recorrência.
    const list = await user.get(`/v1/entries?accountId=${accountId}&from=${firstOfMonth(today)}`);
    const viaApi = (list.body.items as Entry[]).filter((e) => e.recurrenceId === res.body.id);
    expect(viaApi).toHaveLength(4);

    const recurrences = await user.get("/v1/recurrences");
    expect(recurrences.body.items).toEqual([expect.objectContaining({ id: res.body.id })]);
    expect(recurrences.body.items[0].nextOccurrence >= today).toBe(true);
  });

  it("começo no passado gera só a partir deste mês; com fim, para no fim", async () => {
    const { user, accountId } = await setup();
    const longAgo = `${addMonthsCivil(today, -6).slice(0, 8)}05`;
    const old = await user.post("/v1/recurrences").send(rent(accountId, { startDate: longAgo }));
    const dates = (await generated(old.body.id)).map((e) => e.date);
    expect(dates[0]! >= firstOfMonth(today)).toBe(true);
    expect(dates).toEqual(
      occurrencesBetween(
        { frequency: "monthly", interval: 1, startDate: longAgo },
        firstOfMonth(today),
        horizon,
      ),
    );

    const weekly = await user.post("/v1/recurrences").send({
      kind: "income",
      amount: 20_000,
      accountId,
      frequency: "weekly",
      startDate: today,
      count: 3,
    });
    expect((await generated(weekly.body.id)).map((e) => e.date)).toHaveLength(3);
  });

  it("recusa cartão, categoria de outro tipo e regra impossível", async () => {
    const { user, accountId } = await setup();
    const member = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
    const card = await t.prisma.account.create({
      data: { spaceId: member.spaceId, kind: "credit_card", name: "Cartão" },
    });
    const onCard = await user.post("/v1/recurrences").send(rent(card.id));
    expect(onCard.body.code).toBe("card_needs_invoice");

    const salary = (
      await t.prisma.category.findFirstOrThrow({
        where: { spaceId: member.spaceId, systemKey: "salary" },
      })
    ).id;
    const wrongKind = await user
      .post("/v1/recurrences")
      .send(rent(accountId, { categoryId: salary }));
    expect(wrongKind.body.code).toBe("category_kind_mismatch");

    const backwards = await user
      .post("/v1/recurrences")
      .send(rent(accountId, { endDate: addMonthsCivil(firstOfMonth(today), -1) }));
    expect(backwards.body.code).toBe("invalid_rule");

    expect(await t.prisma.recurrence.count({ where: { spaceId: member.spaceId } })).toBe(0);
  });

  it("clique duplo com a mesma chave cria uma recorrência só", async () => {
    const { user, accountId } = await setup();
    const body = rent(accountId);
    const first = await user
      .post("/v1/recurrences")
      .set("Idempotency-Key", "recorr-0001")
      .send(body);
    const second = await user
      .post("/v1/recurrences")
      .set("Idempotency-Key", "recorr-0001")
      .send(body);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(second.body.id).toBe(first.body.id);
    expect((await user.get("/v1/recurrences")).body.items).toHaveLength(1);
  });

  it("lançamento gerado não conta como lançamento à mão no evento de uso", async () => {
    const { user, accountId } = await setup();
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    await user.post("/v1/recurrences").send(rent(accountId));
    const calls = track.mock.calls.filter(([name]) => name === "entry_created");
    track.mockRestore();
    expect(calls).toEqual([]);
  });
});

describe("lançamentos de uma conta recorrente (M2-22)", () => {
  it("filtra por recorrência, junto com período, página e lixeira", async () => {
    const { user, accountId } = await setup();
    const rentId = (await user.post("/v1/recurrences").send(rent(accountId))).body.id as string;
    await user.post("/v1/recurrences").send(rent(accountId, { description: "Internet" }));
    await user
      .post("/v1/entries")
      .send({ kind: "expense", amount: 1_000, accountId, date: firstOfMonth(today) });
    const newestFirst = (await generated(rentId)).reverse();
    const ids = newestFirst.map((e) => e.id);
    const idsOf = (body: { items: Entry[] }) => body.items.map((e) => e.id);

    const all = await user.get(`/v1/entries?recurrenceId=${rentId}`);
    expect(all.status).toBe(200);
    expect(idsOf(all.body)).toEqual(ids);

    const { date } = newestFirst[1]!;
    const oneDay = await user.get(`/v1/entries?recurrenceId=${rentId}&from=${date}&to=${date}`);
    expect(idsOf(oneDay.body)).toEqual([ids[1]]);

    const first = await user.get(`/v1/entries?recurrenceId=${rentId}&limit=3`);
    expect(idsOf(first.body)).toEqual(ids.slice(0, 3));
    const second = await user.get(
      `/v1/entries?recurrenceId=${rentId}&limit=3&cursor=${first.body.nextCursor}`,
    );
    expect(idsOf(second.body)).toEqual(ids.slice(3));
    expect(second.body.nextCursor).toBeNull();

    expect((await user.del(`/v1/entries/${ids[0]}`)).status).toBe(204);
    const left = await user.get(`/v1/entries?recurrenceId=${rentId}`);
    expect(idsOf(left.body)).toEqual(ids.slice(1));
    const trash = await user.get(`/v1/entries?recurrenceId=${rentId}&trash=true`);
    expect(idsOf(trash.body)).toEqual([ids[0]]);
  });

  it("recusa id inválido", async () => {
    const { user } = await setup();
    expect((await user.get("/v1/entries?recurrenceId=aluguel")).status).toBe(400);
  });
});

describe("agendador (RNF-DAD-13)", () => {
  it("não gera quando a recorrência é pausada depois da seleção do agendador", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId));
    const service = t.app.get(RecurrencesService) as unknown as {
      generateOne(id: string, reference: string): Promise<boolean>;
    };
    const generate = service.generateOne.bind(service);
    const pause = vi.spyOn(service, "generateOne").mockImplementation(async (id, reference) => {
      if (id === res.body.id) {
        await t.prisma.recurrence.update({ where: { id }, data: { pausedAt: new Date() } });
      }
      return generate(id, reference);
    });
    try {
      await t.app.get(RecurrencesService).generateAll(addMonthsCivil(today, 1));
      expect(pause).toHaveBeenCalledWith(res.body.id, addMonthsCivil(today, 1));
      expect(await generated(res.body.id)).toHaveLength(4);
    } finally {
      pause.mockRestore();
    }
  });

  it("completa o horizonte com o passar do tempo e não gera em dobro", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId));
    const service = t.app.get(RecurrencesService);
    expect(await generated(res.body.id)).toHaveLength(4);

    // Um mês depois, o horizonte anda um mês.
    const nextMonth = addMonthsCivil(today, 1);
    await service.generateAll(nextMonth);
    const after = await generated(res.body.id);
    expect(after).toHaveLength(5);
    expect(after.at(-1)!.date <= addMonthsCivil(nextMonth, 3)).toBe(true);

    // Rodar de novo no mesmo dia não cria nada.
    await service.generateAll(nextMonth);
    expect(await generated(res.body.id)).toHaveLength(5);

    // Mesmo se a marca de "gerado até" se perder, rodar de novo não duplica nada.
    await t.prisma.recurrence.update({
      where: { id: res.body.id },
      data: { generatedUntil: null },
    });
    await service.generateAll(nextMonth);
    expect(await generated(res.body.id)).toHaveLength(5);
    const back = await t.prisma.recurrence.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(back.generatedUntil?.toISOString().slice(0, 10)).toBe(addMonthsCivil(nextMonth, 3));

    // A tarefa está registrada no agendador único e roda por ele.
    expect(await t.app.get(SchedulerService).runNow(GENERATE_JOB)).toBe(true);
    expect(await generated(res.body.id)).toHaveLength(5);
  });

  it("conta arquivada fica parada até desarquivar", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId));
    await user.patch(`/v1/accounts/${accountId}`).send({ version: 1, archived: true });
    await t.app.get(RecurrencesService).generateAll(addMonthsCivil(today, 2));
    expect(await generated(res.body.id)).toHaveLength(4);
  });

  it("uma recorrência com erro não impede as outras de gerar", async () => {
    const { user, accountId } = await setup();
    const broken = await user.post("/v1/recurrences").send(rent(accountId));
    const fine = await user.post("/v1/recurrences").send(rent(accountId, { amount: 5_000 }));
    const service = t.app.get(RecurrencesService);
    const generateInTx = t.app.get(EntriesService).generateInTx.bind(t.app.get(EntriesService));
    const spy = vi
      .spyOn(t.app.get(EntriesService), "generateInTx")
      .mockImplementation((tx, spaceId, template, dates) =>
        template.recurrenceId === broken.body.id
          ? Promise.reject(new Error("de propósito"))
          : generateInTx(tx, spaceId, template, dates),
      );
    await service.generateAll(addMonthsCivil(today, 1));
    spy.mockRestore();
    expect(await generated(fine.body.id)).toHaveLength(5);
    expect(await generated(broken.body.id)).toHaveLength(4);
  });

  it("a tarefa que falha vai para o log e não derruba o agendador", async () => {
    const scheduler = t.app.get(SchedulerService);
    scheduler.register({
      name: "teste.falha",
      everyMs: 60_000,
      run: () => Promise.reject(new Error("de propósito")),
    });
    expect(await scheduler.runNow("teste.falha")).toBe(false);
    expect(() =>
      scheduler.register({ name: GENERATE_JOB, everyMs: 1, run: async () => {} }),
    ).toThrow();
  });
});

describe("editar: só esta ou esta e as próximas (RNF-DAD-08)", () => {
  it("'só esta' é editar o lançamento; 'esta e as próximas' troca o resto e preserva o que foi mexido", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId));
    const [first, second, third, fourth] = await generated(res.body.id);

    // Só esta: a segunda fica R$ 1.600,00; as outras não mudam.
    const onlyThis = await user
      .patch(`/v1/entries/${second!.id}`)
      .send({ version: 1, amount: 160_000 });
    expect(onlyThis.status).toBe(200);
    // A primeira foi paga.
    await user.patch(`/v1/entries/${first!.id}`).send({ version: 1, paid: true });

    // Esta e as próximas, a partir da segunda: o aluguel vira R$ 1.700,00.
    const future = await user
      .patch(`/v1/recurrences/${res.body.id}`)
      .send({ version: 1, from: second!.date, amount: 170_000 });
    expect(future.status).toBe(200);
    expect(future.body).toMatchObject({ amount: 170_000, startDate: second!.date });
    expect(future.body.id).not.toBe(res.body.id);

    // A antiga fica com a paga e a editada à mão; a nova tem as outras com o valor novo.
    const old = await generated(res.body.id);
    expect(old.map((e) => [e.date, e.amount, e.paid])).toEqual([
      [first!.date, 150_000, true],
      [second!.date, 160_000, false],
    ]);
    const next = await generated(future.body.id);
    expect(next.map((e) => [e.date, e.amount])).toEqual([
      [third!.date, 170_000],
      [fourth!.date, 170_000],
    ]);

    const list = (await user.get("/v1/recurrences")).body.items as { id: string }[];
    expect(list.map((r) => r.id)).toContain(future.body.id);

    const stale = await user
      .patch(`/v1/recurrences/${res.body.id}`)
      .send({ version: 1, from: second!.date, amount: 1 });
    expect(stale.body.code).toBe("version_conflict");

    const log = await t.prisma.auditLog.findMany({
      where: { entityType: "recurrence", entityId: res.body.id },
      orderBy: { createdAt: "asc" },
    });
    expect(log.map((l) => [l.action, l.actorUserId])).toEqual([
      ["create", user.id],
      ["update", user.id],
    ]);
  });

  it("a partir da primeira data, a antiga some; data fora da regra é recusada", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId));
    const notADay = await user
      .patch(`/v1/recurrences/${res.body.id}`)
      .send({ version: 1, from: `${firstOfMonth(today).slice(0, 8)}02`, amount: 1 });
    expect(notADay.body.code).toBe("not_an_occurrence");

    const all = await user
      .patch(`/v1/recurrences/${res.body.id}`)
      .send({ version: 1, from: firstOfMonth(today), description: null });
    expect(all.status).toBe(200);
    expect(await generated(res.body.id)).toEqual([]);
    expect(await generated(all.body.id)).toHaveLength(4);
    expect((await user.get("/v1/recurrences")).body.items.map((r: { id: string }) => r.id)).toEqual(
      [all.body.id],
    );
  });
});

describe("parar a recorrência", () => {
  it("tira os futuros ainda não pagos nem mexidos, e o agendador não gera mais", async () => {
    const { user, accountId } = await setup();
    const res = await user.post("/v1/recurrences").send(rent(accountId, { startDate: today }));
    const [first] = await generated(res.body.id);
    await user.patch(`/v1/entries/${first!.id}`).send({ version: 1, paid: true });

    expect((await user.del(`/v1/recurrences/${res.body.id}`)).status).toBe(204);
    expect((await generated(res.body.id)).map((e) => e.id)).toEqual([first!.id]);
    expect((await user.get("/v1/recurrences")).body.items).toEqual([]);

    await t.app.get(RecurrencesService).generateAll(addMonthsCivil(today, 2));
    expect(await generated(res.body.id)).toHaveLength(1);
    expect((await user.del(`/v1/recurrences/${res.body.id}`)).status).toBe(404);
  });
});
