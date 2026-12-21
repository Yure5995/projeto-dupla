import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { MAIL_TEXTS } from "../src/mail/mail.texts";
import { MailDeliveryError } from "../src/mail/mailer";
import {
  closedMonth,
  MONTH_CLOSING_JOB,
  MonthClosingService,
} from "../src/reports/month-closing.service";
import { SchedulerService } from "../src/scheduler/scheduler.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Fechamento do mês (M3-30, RF-REL-05). Cada teste usa um mês longe no futuro, só dele, para não
// cruzar com os lançamentos dos outros testes; a conferência é sempre pelo e-mail da pessoa do teste.

let t: TestApp;
let service: MonthClosingService;

beforeAll(async () => {
  t = await startTestApp();
  service = t.app.get(MonthClosingService);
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
    .send({ kind: "checking", name: "Conta", openingBalance: 100_000 });
  expect(account.status).toBe(201);
  const accountId = account.body.id as string;
  const entry = async (body: Record<string, unknown>) => {
    const res = await user.post("/v1/entries").send({ accountId, ...body });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body as { id: string };
  };
  const category = async (name: string, parentId?: string) => {
    const res = await user
      .post("/v1/categories")
      .send(parentId ? { name, parentId } : { name, kind: "expense" });
    expect(res.status).toBe(201);
    return res.body.id as string;
  };
  return { user, accountId, entry, category };
}

/** O R$ do formato brasileiro vem com espaço que não quebra; aqui vira espaço comum. */
const plain = (messages: string[]) => messages.map((m) => m.replace(/\s+/g, " "));

const closingsTo = (user: TestUser) => t.mailer.monthClosings.filter((m) => m.to === user.email);

describe("aviso de fechamento do mês", () => {
  it("o mês fechado é o anterior ao de hoje", () => {
    expect(closedMonth("2035-04-01")).toBe("2035-03");
    expect(closedMonth("2036-01-01")).toBe("2035-12");
    expect(closedMonth("2036-03-07")).toBe("2036-02");
  });

  it("no dia 1, avisa quem lançou no mês que fechou, uma vez só", async () => {
    const { user, entry } = await person("fechamento-avisa");
    await entry({ kind: "expense", amount: 5_000, date: "2035-03-10" });
    const quiet = await person("fechamento-sem-lancamento");
    // Lançou em outro mês: não tem o que fechar em março.
    await quiet.entry({ kind: "expense", amount: 5_000, date: "2035-05-10" });

    const first = await service.run(noon("2035-04-01"));
    expect(first.month).toBe("2035-03");
    expect(closingsTo(user)).toEqual([{ to: user.email, monthName: "março" }]);
    expect(closingsTo(quiet.user)).toEqual([]);

    // Na mesma hora e nos dias seguintes, não manda de novo.
    await service.run(noon("2035-04-01"));
    await service.run(noon("2035-04-02"));
    expect(closingsTo(user)).toHaveLength(1);
  });

  it("não manda de madrugada nem depois do dia 7", async () => {
    const { user, entry } = await person("fechamento-janela");
    await entry({ kind: "income", amount: 300_000, date: "2035-06-05" });
    // 05:00 em São Paulo.
    expect((await service.run(new Date("2035-07-01T08:00:00Z"))).month).toBeNull();
    expect((await service.run(noon("2035-07-08"))).month).toBeNull();
    expect(closingsTo(user)).toEqual([]);
    // A API ficou parada no dia 1: ainda avisa até o dia 7.
    await service.run(noon("2035-07-07"));
    expect(closingsTo(user)).toEqual([{ to: user.email, monthName: "junho" }]);
  });

  it("lançamento apagado não conta como movimento do mês", async () => {
    const { user, entry } = await person("fechamento-apagado");
    const gone = await entry({ kind: "expense", amount: 9_999, date: "2035-08-10" });
    expect((await user.del(`/v1/entries/${gone.id}`)).status).toBe(204);
    await service.run(noon("2035-09-01"));
    expect(closingsTo(user)).toEqual([]);
  });

  it("se o envio falhar, tenta de novo na próxima rodada", async () => {
    const { user, entry } = await person("fechamento-falha");
    await entry({ kind: "expense", amount: 5_000, date: "2035-10-15" });
    const send = vi
      .spyOn(t.mailer, "sendMonthClosing")
      .mockRejectedValueOnce(new MailDeliveryError(500, "internal_server_error"));

    const first = await service.run(noon("2035-11-01"));
    expect(first.failed).toBeGreaterThanOrEqual(1);
    expect(closingsTo(user)).toEqual([]);

    send.mockRestore();
    await service.run(noon("2035-11-01"));
    expect(closingsTo(user)).toEqual([{ to: user.email, monthName: "outubro" }]);
  });

  it("o e-mail não leva valor", () => {
    expect(MAIL_TEXTS.monthClosing.subject("março")).toBe("O fechamento de março está pronto");
    expect(MAIL_TEXTS.monthClosing.text("março")).toBe(
      "O mês de março fechou.\n\nAbra o Rumo para ver quanto entrou, quanto saiu, quanto sobrou e onde você mais gastou.",
    );
  });

  it("está registrada no agendador", async () => {
    expect(await t.app.get(SchedulerService).runNow(MONTH_CLOSING_JOB)).toBe(true);
  });
});

describe("GET /v1/reports/:month/closing", () => {
  it("resume quanto entrou, saiu, sobrou e as 3 categorias com mais gasto", async () => {
    const { user, entry, category } = await person("fechamento-resumo");
    const casa = await category("Apê");
    const condominio = await category("Condomínio", casa);
    const mercado = await category("Feira");
    const lazer = await category("Passeio");
    const roupa = await category("Sapatos");
    await entry({ kind: "income", amount: 500_000, date: "2036-02-05" });
    await entry({ kind: "expense", amount: 150_000, date: "2036-02-06", categoryId: condominio });
    await entry({ kind: "expense", amount: 80_000, date: "2036-02-07", categoryId: mercado });
    await entry({ kind: "expense", amount: 30_000, date: "2036-02-08", categoryId: lazer });
    await entry({ kind: "expense", amount: 10_000, date: "2036-02-09", categoryId: roupa });
    await entry({ kind: "expense", amount: 5_000, date: "2036-02-10" });
    // Outro mês não entra.
    await entry({ kind: "expense", amount: 99_000, date: "2036-03-01", categoryId: roupa });

    const res = await user.get("/v1/reports/2036-02/closing");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      month: "2036-02",
      income: 500_000,
      expense: 275_000,
      surplus: 225_000,
      topCategories: [
        { categoryId: casa, name: "Apê", amount: 150_000 },
        { categoryId: mercado, name: "Feira", amount: 80_000 },
        { categoryId: lazer, name: "Passeio", amount: 30_000 },
      ],
    });
    expect(plain(res.body.messages)).toEqual([
      "Em fevereiro, entrou R$ 5.000,00 e saiu R$ 2.750,00.",
      "Sobrou R$ 2.250,00.",
      "Onde mais gastou: Apê (R$ 1.500,00), Feira (R$ 800,00), Passeio (R$ 300,00).",
    ]);
  });

  it("mês no vermelho diz quanto faltou, e gasto sem categoria aparece com nome", async () => {
    const { user, entry } = await person("fechamento-vermelho");
    await entry({ kind: "income", amount: 100_000, date: "2036-05-05" });
    await entry({ kind: "expense", amount: 130_000, date: "2036-05-06" });

    const res = await user.get("/v1/reports/2036-05/closing");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ surplus: -30_000 });
    expect(res.body.topCategories).toEqual([
      { categoryId: null, name: null, amount: 130_000, share: 10_000 },
    ]);
    expect(plain(res.body.messages)).toEqual([
      "Em maio, entrou R$ 1.000,00 e saiu R$ 1.300,00.",
      "Faltou R$ 300,00: saiu mais do que entrou.",
      "Onde mais gastou: Sem categoria (R$ 1.300,00).",
    ]);
  });

  it("mês sem lançamento volta zerado, com uma frase só", async () => {
    const { user } = await person("fechamento-vazio");
    const res = await user.get("/v1/reports/2036-08/closing");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      month: "2036-08",
      income: 0,
      expense: 0,
      surplus: 0,
      topCategories: [],
      messages: ["Nenhuma entrada ou gasto lançado em agosto."],
    });
  });

  it("recusa mês fora do formato", async () => {
    const { user } = await person("fechamento-mes-errado");
    expect((await user.get("/v1/reports/2036-13/closing")).status).toBe(400);
  });
});
