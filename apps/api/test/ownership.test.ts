import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { ModulesContainer } from "@nestjs/core";
import { maskCpf } from "@rumo/tipos";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { todayInSaoPaulo } from "../src/common/civil-date";
import { IS_PUBLIC } from "../src/common/public.decorator";
import { loadPartners } from "../src/partners/load-partners";
import { PARTNER_CONSENT_VERSION } from "../src/partners/partner-leads.texts";
import { freshEmail, freshIp, startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// "Outro usuário não acessa" (M0-13, RNF-SEG-13 e RNF-SEG-14).
// Cada rota fechada tem aqui um teste em que a Bia tenta ver ou mexer no que é da Ana.
// O teste "toda rota fechada tem um caso" descobre as rotas no próprio Nest: rota nova sem caso aqui
// faz o CI falhar. Para cobrir uma rota nova, acrescente uma entrada em `cases`.

type Case = (ana: TestUser, bia: TestUser, t: TestApp) => Promise<void>;

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  // Os outros arquivos usam o mesmo banco e apagam os parceiros.
  await t.prisma.partnerLead.deleteMany();
  await t.prisma.partnerConsent.deleteMany();
  await t.prisma.partner.deleteMany();
  await t.close();
});

/** Ana pede a troca de e-mail e fica com os dois códigos esperando confirmação. */
async function pendingChange(ana: TestUser) {
  const newEmail = freshEmail("novo");
  expect((await ana.post("/v1/me/email-change").send({ newEmail })).status).toBe(202);
  return {
    newEmail,
    oldCode: t.mailer.lastChangeCodeFor(ana.email),
    newCode: t.mailer.lastChangeCodeFor(newEmail),
  };
}

const sessionIds = async (user: TestUser) =>
  ((await user.get("/v1/auth/sessions")).body.items as { id: string }[]).map((s) => s.id);

interface CategoryItem {
  id: string;
  name: string;
  version: number;
  children: CategoryItem[];
}
const categoryTree = async (user: TestUser) =>
  (await user.get("/v1/categories")).body.items as CategoryItem[];
const allCategoryIds = (tree: CategoryItem[]): string[] =>
  tree.flatMap((c) => [c.id, ...allCategoryIds(c.children)]);

/** Ana com uma conta e um gasto de R$ 50,00 nela. */
async function anaEntry(ana: TestUser) {
  const account = await ana
    .post("/v1/accounts")
    .send({ kind: "checking", name: `Conta ${Date.now()}`, openingBalance: 100_000 });
  const entry = await ana
    .post("/v1/entries")
    .send({ kind: "expense", amount: 5_000, date: "2026-12-01", accountId: account.body.id });
  expect(entry.status).toBe(201);
  return {
    accountId: account.body.id as string,
    entry: entry.body as { id: string; version: number },
  };
}

/** Ana com o consórcio fictício escolhido e o pedido mandado a ele (e-mail na memória). */
async function anaLead(ana: TestUser) {
  const file = path.resolve(__dirname, "../prisma/data/partners.test.json");
  await loadPartners(t.prisma, JSON.parse(readFileSync(file, "utf8")), {
    production: false,
    today: "2026-12-01",
  });
  const partner = await t.prisma.partner.findUniqueOrThrow({ where: { key: "teste-consorcio" } });
  const { version } = (await ana.get("/v1/me/profile")).body as { version: number };
  await ana.patch("/v1/me/profile").send({ version, name: "Ana Teste" });
  await anaGoal(ana);
  const plan = await ana.post("/v1/plan").send({ path: "consortium", partnerId: partner.id });
  expect(plan.status, JSON.stringify(plan.body)).toBe(201);
  const body = { planId: plan.body.id, accepted: true, consentVersion: PARTNER_CONSENT_VERSION };
  const lead = await ana.post("/v1/partner-leads").send(body);
  expect(lead.status, JSON.stringify(lead.body)).toBe(201);
  return { leadId: lead.body.id as string, body };
}

/** Ana com uma meta e um aporte de R$ 100,00 nela. */
async function anaGoal(ana: TestUser) {
  const goal = await ana
    .post("/v1/goal")
    .send({ kind: "car", target: 5_000_000, desiredMonth: todayInSaoPaulo().slice(0, 7) });
  expect(goal.status).toBe(201);
  const added = await ana
    .post("/v1/goal/contributions")
    .send({ date: todayInSaoPaulo(), amount: 10_000 });
  expect(added.status).toBe(201);
  return {
    goal: goal.body as { id: string; version: number },
    contributionId: added.body.contribution.id as string,
  };
}

/** Ana com uma tag e um gasto marcado com ela. */
async function anaTag(ana: TestUser) {
  const { accountId } = await anaEntry(ana);
  const tag = await ana.post("/v1/tags").send({ name: `Viagem ${Date.now()}` });
  expect(tag.status).toBe(201);
  const entry = await ana.post("/v1/entries").send({
    kind: "expense",
    amount: 2_000,
    date: "2026-12-02",
    accountId,
    tagIds: [tag.body.id],
  });
  expect(entry.status).toBe(201);
  return { tag: tag.body as { id: string; name: string; version: number }, entryId: entry.body.id };
}

/** Ana com uma categoria de gasto, um gasto de R$ 50,00 nela e limite de R$ 300,00 no mês. */
async function anaBudget(ana: TestUser, month: string) {
  const { accountId } = await anaEntry(ana);
  const category = await ana
    .post("/v1/categories")
    .send({ name: `Mercado ${Date.now()}`, kind: "expense" });
  const categoryId = category.body.id as string;
  const entry = await ana
    .post("/v1/entries")
    .send({ kind: "expense", amount: 5_000, date: `${month}-10`, accountId, categoryId });
  expect(entry.status).toBe(201);
  const budget = await ana
    .put(`/v1/budgets/${month}`)
    .send({ limits: [{ categoryId, amount: 30_000 }] });
  expect(budget.status).toBe(200);
  return { categoryId };
}

/** Ana com uma assinatura de R$ 99,00 por mês, começando hoje. */
async function anaRecurrence(ana: TestUser) {
  const { accountId } = await anaEntry(ana);
  const recurrence = await ana.post("/v1/recurrences").send({
    kind: "expense",
    amount: 9_900,
    accountId,
    frequency: "monthly",
    startDate: new Date().toISOString().slice(0, 10),
    isSubscription: true,
  });
  expect(recurrence.status).toBe(201);
  return { accountId, recurrence: recurrence.body as { id: string; startDate: string } };
}

const IMPORT_CSV = "Data;Valor\n01/12/2026;-10,00\n";

/** Ana com a prévia de um extrato CSV, ainda sem confirmar. */
async function anaImport(ana: TestUser): Promise<string> {
  const { accountId } = await anaEntry(ana);
  const preview = await ana
    .post("/v1/imports")
    .field("accountId", accountId)
    .field("dateColumn", "0")
    .field("amountColumn", "1")
    .attach("file", Buffer.from(IMPORT_CSV), "extrato.csv");
  expect(preview.status).toBe(201);
  return preview.body.id as string;
}

/** Ana com duas cobranças iguais, com um mês entre elas, importadas de um extrato (M3-28). */
async function anaImportedSubscription(ana: TestUser) {
  const { accountId } = await anaEntry(ana);
  const br = (date: string) => date.split("-").reverse().join("/");
  const today = todayInSaoPaulo();
  const day = (offset: number) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offset);
    return br(d.toISOString().slice(0, 10));
  };
  const csv = `Data;Descrição;Valor\n${day(-40)};Streaming Bom;-39,90\n${day(-10)};Streaming Bom;-39,90\n`;
  const preview = await ana
    .post("/v1/imports")
    .field("accountId", accountId)
    .field("dateColumn", "0")
    .field("descriptionColumn", "1")
    .field("amountColumn", "2")
    .attach("file", Buffer.from(csv), "extrato.csv");
  expect(preview.status).toBe(201);
  const id = preview.body.id as string;
  expect((await ana.post(`/v1/imports/${id}/confirm`).send({ version: 1 })).status).toBe(200);
  return { key: "streaming bom" };
}

const suggestionKeys = async (user: TestUser) =>
  (
    (await user.get("/v1/recurrences/subscriptions/suggestions")).body.items as { key: string }[]
  ).map((s) => s.key);

/** Ana com uma regra "mercado" numa categoria de gasto dela. */
async function anaRule(ana: TestUser) {
  const category = await ana.post("/v1/categories").send({ name: "Mercado", kind: "expense" });
  const categoryId = category.body.id as string;
  const rule = await ana.post("/v1/category-rules").send({ pattern: "Mercado", categoryId });
  expect(rule.status).toBe(201);
  return { id: rule.body.id as string, categoryId };
}

const lessonsDone = async (user: TestUser) =>
  ((await user.get("/v1/lessons")).body.items as { lesson: string; completedAt: string | null }[])
    .filter((item) => item.completedAt !== null)
    .map((item) => item.lesson);

/** Ana com uma conversa com o assistente, já com uma pergunta e a resposta (provedor falso). */
async function anaConversation(ana: TestUser): Promise<string> {
  const created = await ana.post("/v1/assistant/conversations");
  expect(created.status).toBe(201);
  const id = created.body.id as string;
  const sent = await ana
    .post(`/v1/assistant/conversations/${id}/messages`)
    .send({ text: "pergunta da Ana" });
  expect(sent.status).toBe(201);
  return id;
}

/** Nem a pessoa comum nem a sessão dela no app servem no painel (M7-02). Os casos de admin: admin.test.ts. */
const adminOnly =
  (method: "get" | "post" | "patch" | "put", url: string, body?: object): Case =>
  async (_ana, bia) => {
    const res = await bia[method](url).send(body);
    expect({ status: res.status, code: res.body.code }).toEqual({
      status: 401,
      code: "unauthenticated",
    });
  };

const cases: Record<string, Case> = {
  "GET /v1/calendar": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const created = await ana.post("/v1/entries").send({
      kind: "expense",
      amount: 5_000,
      date: "2026-12-01",
      accountId,
      paid: false,
      dueOn: "2026-12-10",
    });
    expect(created.status).toBe(201);
    expect((await ana.get("/v1/calendar?month=2026-12")).body.items).toEqual([
      expect.objectContaining({ id: created.body.id }),
    ]);
    const foreign = await bia.get("/v1/calendar?month=2026-12");
    expect(foreign.status).toBe(200);
    expect(foreign.body.items).toEqual([]);
  },

  "PATCH /v1/calendar/:id/settle": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const created = await ana.post("/v1/entries").send({
      kind: "expense",
      amount: 5_000,
      date: "2026-12-01",
      accountId,
      paid: false,
      dueOn: "2026-12-10",
    });
    expect(created.status).toBe(201);
    const foreign = await bia
      .patch(`/v1/calendar/${created.body.id}/settle`)
      .send({ version: created.body.version, paidOn: "2026-12-01" });
    expect(foreign.status).toBe(404);
    expect((await ana.get(`/v1/entries/${created.body.id}`)).body.paid).toBe(false);
  },

  "GET /v1/me": async (ana, bia) => {
    const me = await bia.get("/v1/me");
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: bia.id, email: bia.email });
    expect(me.body.id).not.toBe(ana.id);
  },

  "GET /v1/me/profile": async (ana, bia) => {
    const saved = await ana
      .patch("/v1/me/profile")
      .send({ version: 1, name: "Ana", city: "Recife" });
    expect(saved.status).toBe(200);
    expect((await bia.get("/v1/me/profile")).body).toEqual({
      name: null,
      city: null,
      maskedCpf: maskCpf(bia.cpf),
      version: 1,
    });
  },

  "PATCH /v1/me/profile": async (ana, bia) => {
    await ana.patch("/v1/me/profile").send({ version: 1, name: "Ana", city: "Recife" });
    // A rota não recebe de quem é o perfil: mandar o id da Ana é recusado.
    const attempt = await bia.patch("/v1/me/profile").send({ version: 1, name: "Bia", id: ana.id });
    expect(attempt.status).toBe(400);
    expect((await bia.patch("/v1/me/profile").send({ version: 1, name: "Bia" })).status).toBe(200);
    expect((await ana.get("/v1/me/profile")).body).toEqual({
      name: "Ana",
      city: "Recife",
      maskedCpf: maskCpf(ana.cpf),
      version: 2,
    });
  },

  "POST /v1/me/profile/cpf": async (ana, bia) => {
    await t.prisma.user.updateMany({
      where: { id: { in: [ana.id, bia.id] } },
      data: { cpfCiphertext: null, cpfHash: null },
    });
    // A rota não recebe de quem é a conta, e o CPF da Bia não entra na conta da Ana.
    const attempt = await bia.post("/v1/me/profile/cpf").send({ cpf: bia.cpf, id: ana.id });
    expect(attempt.status).toBe(400);
    expect((await bia.post("/v1/me/profile/cpf").send({ cpf: bia.cpf })).status).toBe(200);
    expect((await ana.get("/v1/me/profile")).body.maskedCpf).toBeNull();
  },

  "POST /v1/me/identity-code": async (ana, bia) => {
    expect((await bia.post("/v1/me/identity-code").send({ purpose: "data_export" })).status).toBe(
      202,
    );
    expect(t.mailer.lastIdentityCodeFor(bia.email, "data_export")).toBeDefined();
    expect(t.mailer.lastIdentityCodeFor(ana.email, "data_export")).toBeUndefined();
    expect(await t.prisma.identityConfirmation.count({ where: { userId: ana.id } })).toBe(0);
  },

  "POST /v1/me/export": async (ana, bia) => {
    await ana.post("/v1/me/identity-code").send({ purpose: "data_export" });
    const anaCode = t.mailer.lastIdentityCodeFor(ana.email, "data_export");
    // O código da Ana não vale na conta da Bia.
    expect((await bia.post("/v1/me/export").send({ code: anaCode })).status).toBe(400);
    await bia.post("/v1/me/identity-code").send({ purpose: "data_export" });
    const file = await bia
      .post("/v1/me/export")
      .send({ code: t.mailer.lastIdentityCodeFor(bia.email, "data_export") });
    expect(file.status).toBe(200);
    const body = JSON.parse(file.text) as { tables: { User: { id: string }[] } };
    expect(body.tables.User.map((u) => u.id)).toEqual([bia.id]);
    expect(file.text).not.toContain(ana.id);
  },

  "POST /v1/me/deletion": async (ana, bia) => {
    await ana.post("/v1/me/identity-code").send({ purpose: "account_deletion" });
    const anaCode = t.mailer.lastIdentityCodeFor(ana.email, "account_deletion");
    expect((await bia.post("/v1/me/deletion").send({ code: anaCode })).status).toBe(400);
    expect((await ana.get("/v1/me/deletion")).body.status).toBe("none");
  },

  "GET /v1/me/deletion": async (ana, bia) => {
    await ana.post("/v1/me/identity-code").send({ purpose: "account_deletion" });
    await ana
      .post("/v1/me/deletion")
      .send({ code: t.mailer.lastIdentityCodeFor(ana.email, "account_deletion") });
    expect((await ana.get("/v1/me/deletion")).body.status).toBe("scheduled");
    expect((await bia.get("/v1/me/deletion")).body).toEqual({ status: "none", effectiveAt: null });
  },

  "DELETE /v1/me/deletion": async (ana, bia) => {
    await ana.post("/v1/me/identity-code").send({ purpose: "account_deletion" });
    await ana
      .post("/v1/me/deletion")
      .send({ code: t.mailer.lastIdentityCodeFor(ana.email, "account_deletion") });
    expect((await bia.del("/v1/me/deletion")).status).toBe(404);
    expect((await ana.get("/v1/me/deletion")).body.status).toBe("scheduled");
  },

  "GET /v1/me/reminders": async (ana, bia) => {
    const off = await ana.patch("/v1/me/reminders/bill").send({ version: 1, enabled: false });
    expect(off.status).toBe(200);
    const biaBill = (await bia.get("/v1/me/reminders")).body.items[0];
    expect(biaBill).toEqual({ kind: "bill", enabled: true, channel: "email", hour: 8, version: 1 });
  },

  "PATCH /v1/me/reminders/:kind": async (ana, bia) => {
    await ana.patch("/v1/me/reminders/goal_contribution").send({ version: 1, hour: 20 });
    // A rota não recebe de quem é a preferência: mandar o id da Ana é recusado.
    const attempt = await bia
      .patch("/v1/me/reminders/goal_contribution")
      .send({ version: 1, enabled: false, userId: ana.id });
    expect(attempt.status).toBe(400);
    const own = await bia.patch("/v1/me/reminders/goal_contribution").send({ version: 1, hour: 7 });
    expect(own.status).toBe(200);
    const anaGoal = (await ana.get("/v1/me/reminders")).body.items[1];
    expect(anaGoal).toMatchObject({ kind: "goal_contribution", enabled: true, hour: 20 });
  },

  "GET /v1/auth/sessions": async (ana, bia) => {
    const anaSessions = await sessionIds(ana);
    expect(anaSessions.length).toBeGreaterThan(0);
    const biaSessions = await sessionIds(bia);
    for (const id of anaSessions) expect(biaSessions).not.toContain(id);
  },

  "DELETE /v1/auth/sessions/:id": async (ana, bia) => {
    const [anaSession] = await sessionIds(ana);
    const attempt = await bia.del(`/v1/auth/sessions/${anaSession}`);
    expect(attempt.status).toBe(404);
    expect(attempt.body.code).toBe("not_found");
    expect((await ana.get("/v1/me")).status).toBe(200);
  },

  "DELETE /v1/auth/sessions": async (ana, bia) => {
    expect((await bia.del("/v1/auth/sessions")).status).toBe(204);
    expect((await ana.get("/v1/me")).status).toBe(200);
  },

  "POST /v1/me/email-change": async (ana, bia) => {
    expect((await bia.post("/v1/me/email-change").send({ newEmail: freshEmail() })).status).toBe(
      202,
    );
    expect((await ana.get("/v1/me/email-change")).body.item).toBeNull();
    expect(await t.prisma.emailChange.count({ where: { userId: ana.id } })).toBe(0);
  },

  "GET /v1/me/email-change": async (ana, bia) => {
    const { newEmail } = await pendingChange(ana);
    expect((await ana.get("/v1/me/email-change")).body.item).toMatchObject({ newEmail });
    expect((await bia.get("/v1/me/email-change")).body.item).toBeNull();
  },

  "POST /v1/me/email-change/confirm": async (ana, bia) => {
    const codes = await pendingChange(ana);
    const body = { oldCode: codes.oldCode, newCode: codes.newCode };
    // Mesmo com os dois códigos certos da Ana, a Bia não confirma a troca dela.
    expect((await bia.post("/v1/me/email-change/confirm").send(body)).status).not.toBe(200);
    const change = await t.prisma.emailChange.findFirstOrThrow({ where: { userId: ana.id } });
    expect(change).toMatchObject({ confirmedAt: null, attempts: 0 });
    // E a tentativa da Bia não gastou nada da Ana: ela confirma normalmente.
    expect((await ana.post("/v1/me/email-change/confirm").send(body)).status).toBe(200);
  },

  "DELETE /v1/me/email-change": async (ana, bia) => {
    const { newEmail } = await pendingChange(ana);
    const attempt = await bia.del("/v1/me/email-change");
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/me/email-change")).body.item).toMatchObject({ newEmail });
  },

  "GET /v1/categories": async (ana, bia) => {
    const anaIds = allCategoryIds(await categoryTree(ana));
    expect(anaIds.length).toBeGreaterThan(0);
    const biaIds = allCategoryIds(await categoryTree(bia));
    for (const id of anaIds) expect(biaIds).not.toContain(id);
  },

  "POST /v1/categories": async (ana, bia) => {
    const [anaFood] = await categoryTree(ana);
    const attempt = await bia
      .post("/v1/categories")
      .send({ name: "Da Bia", parentId: anaFood!.id });
    expect(attempt.status).toBe(404);
    expect(attempt.body.code).toBe("not_found");
    const [after] = await categoryTree(ana);
    expect(after!.children.map((c) => c.name)).not.toContain("Da Bia");
  },

  "PATCH /v1/categories/:id": async (ana, bia) => {
    const [anaFirst] = await categoryTree(ana);
    const attempt = await bia
      .patch(`/v1/categories/${anaFirst!.id}`)
      .send({ version: anaFirst!.version, name: "Mudado pela Bia", hidden: true });
    expect(attempt.status).toBe(404);
    const [after] = await categoryTree(ana);
    expect(after).toMatchObject({
      name: anaFirst!.name,
      hidden: false,
      version: anaFirst!.version,
    });
  },

  "GET /v1/tags": async (ana, bia) => {
    const { tag, entryId } = await anaTag(ana);
    const biaTags = await bia.get("/v1/tags");
    expect(biaTags.status).toBe(200);
    expect(biaTags.body.items.map((x: { id: string }) => x.id)).not.toContain(tag.id);
    // Filtrar pela tag da Ana não mostra o lançamento dela.
    const filtered = await bia.get(`/v1/entries?tagId=${tag.id}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.items.map((e: { id: string }) => e.id)).not.toContain(entryId);
  },

  "POST /v1/tags": async (ana, bia) => {
    const { tag } = await anaTag(ana);
    // O mesmo nome na Bia é outra tag: o nome só é único dentro do espaço.
    const same = await bia.post("/v1/tags").send({ name: tag.name });
    expect(same.status).toBe(201);
    expect(same.body.id).not.toBe(tag.id);
    // A Bia não marca o lançamento dela com a tag da Ana.
    const biaAccount = await bia
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Da Bia", openingBalance: 0 });
    const attempt = await bia.post("/v1/entries").send({
      kind: "expense",
      amount: 1,
      date: "2026-12-01",
      accountId: biaAccount.body.id,
      tagIds: [tag.id],
    });
    expect(attempt.status).toBe(404);
    expect(attempt.body.code).toBe("tag_not_found");
  },

  "PATCH /v1/tags/:id": async (ana, bia) => {
    const { tag } = await anaTag(ana);
    const attempt = await bia
      .patch(`/v1/tags/${tag.id}`)
      .send({ version: tag.version, name: "Mudada pela Bia" });
    expect(attempt.status).toBe(404);
    const anaTags = (await ana.get("/v1/tags")).body.items as { id: string; name: string }[];
    expect(anaTags.find((x) => x.id === tag.id)?.name).toBe(tag.name);
  },

  "DELETE /v1/tags/:id": async (ana, bia) => {
    const { tag, entryId } = await anaTag(ana);
    expect((await bia.del(`/v1/tags/${tag.id}`)).status).toBe(404);
    expect((await ana.get(`/v1/entries/${entryId}`)).body.tagIds).toEqual([tag.id]);
  },

  "GET /v1/accounts": async (ana, bia) => {
    const created = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Da Ana", openingBalance: 50_000 });
    expect(created.status).toBe(201);
    const biaList = await bia.get("/v1/accounts?includeArchived=true");
    expect(biaList.status).toBe(200);
    expect(biaList.body.items.map((a: { id: string }) => a.id)).not.toContain(created.body.id);
    expect(biaList.body.total).toBe(0);
  },

  "POST /v1/accounts": async (ana, bia) => {
    const created = await bia
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Da Bia", openingBalance: 1_000 });
    expect(created.status).toBe(201);
    const anaList = await ana.get("/v1/accounts?includeArchived=true");
    expect(anaList.body.items.map((a: { id: string }) => a.id)).not.toContain(created.body.id);
  },

  "PATCH /v1/accounts/:id": async (ana, bia) => {
    const created = await ana
      .post("/v1/accounts")
      .send({ kind: "savings", name: "Reserva", openingBalance: 9_000 });
    const attempt = await bia
      .patch(`/v1/accounts/${created.body.id}`)
      .send({ version: 1, name: "Da Bia agora", archived: true });
    expect(attempt.status).toBe(404);
    const anaList = await ana.get("/v1/accounts");
    expect(anaList.body.items).toContainEqual(
      expect.objectContaining({
        id: created.body.id,
        name: "Reserva",
        archived: false,
        version: 1,
      }),
    );
  },

  "GET /v1/cards": async (ana, bia) => {
    const created = await ana
      .post("/v1/cards")
      .send({ name: "Cartão da Ana", creditLimit: 300_000, closingDay: 22, dueDay: 8 });
    expect(created.status).toBe(201);
    const biaList = await bia.get("/v1/cards?includeArchived=true");
    expect(biaList.status).toBe(200);
    expect(biaList.body.items).toEqual([]);
  },

  "POST /v1/cards": async (ana, bia) => {
    const created = await bia
      .post("/v1/cards")
      .send({ name: "Cartão da Bia", creditLimit: 100_000, closingDay: 5, dueDay: 15 });
    expect(created.status).toBe(201);
    const anaList = await ana.get("/v1/cards?includeArchived=true");
    expect(anaList.body.items.map((c: { id: string }) => c.id)).not.toContain(created.body.id);
  },

  "PATCH /v1/cards/:id": async (ana, bia) => {
    const created = await ana
      .post("/v1/cards")
      .send({ name: "Cartão", creditLimit: 200_000, closingDay: 10, dueDay: 20 });
    const attempt = await bia
      .patch(`/v1/cards/${created.body.id}`)
      .send({ version: 1, creditLimit: 9_999_999, archived: true });
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/cards")).body.items).toContainEqual(
      expect.objectContaining({
        id: created.body.id,
        creditLimit: 200_000,
        archived: false,
        version: 1,
      }),
    );
  },

  "GET /v1/cards/:id/invoices": async (ana, bia) => {
    const card = await ana
      .post("/v1/cards")
      .send({ name: "Cartão com fatura", creditLimit: 200_000, closingDay: 10, dueDay: 20 });
    const bought = await ana
      .post(`/v1/cards/${card.body.id}/purchases`)
      .send({ amount: 12_345, date: "2026-12-01", description: "Segredo da Ana" });
    expect(bought.status).toBe(201);
    const attempt = await bia.get(`/v1/cards/${card.body.id}/invoices`);
    expect(attempt.status).toBe(404);
    expect(JSON.stringify(attempt.body)).not.toContain("Segredo da Ana");
  },

  "POST /v1/cards/:id/purchases": async (ana, bia, t) => {
    const card = await ana
      .post("/v1/cards")
      .send({ name: "Cartão de compras", creditLimit: 200_000, closingDay: 10, dueDay: 20 });
    expect(card.status).toBe(201);
    const attempt = await bia
      .post(`/v1/cards/${card.body.id}/purchases`)
      .send({ amount: 50_000, date: "2026-12-01", installments: 2 });
    expect(attempt.status).toBe(404);
    expect(await t.prisma.invoice.count({ where: { cardAccountId: card.body.id } })).toBe(0);
    expect(await t.prisma.movement.count({ where: { accountId: card.body.id } })).toBe(0);
  },

  "POST /v1/cards/:id/invoices/:month/settlements": async (ana, bia) => {
    const card = await ana.post("/v1/cards").send({
      name: "Cartão para pagar",
      creditLimit: 100_000,
      closingDay: 25,
      dueDay: 5,
    });
    expect(card.status).toBe(201);
    const date = "2026-12-10";
    const purchase = await ana
      .post(`/v1/cards/${card.body.id}/purchases`)
      .send({ amount: 8_000, date });
    expect(purchase.status).toBe(201);
    const month = purchase.body.installments[0].invoiceMonth;
    const url = `/v1/cards/${card.body.id}/invoices/${month}/settlements`;
    const credit = { kind: "credit", amount: 2_000, date, description: "Estorno de compra" };
    expect((await bia.post(url).send(credit)).status).toBe(404);
    const credited = await ana.post(url).send(credit);
    expect(credited.status).toBe(201);
    expect(credited.body.remaining).toBe(6_000);
    const account = await ana.post("/v1/accounts").send({
      kind: "checking",
      name: "Conta para pagar",
      openingBalance: 40_000,
    });
    expect(account.status).toBe(201);
    const payment = { kind: "payment", fromAccountId: account.body.id, amount: 6_000, date };
    const paid = await ana.post(url).set("Idempotency-Key", "pay-invoice").send(payment);
    expect(paid.status).toBe(201);
    expect(paid.body.remaining).toBe(0);
    expect((await ana.post(url).set("Idempotency-Key", "pay-invoice").send(payment)).body).toEqual(
      paid.body,
    );
    expect((await ana.del(`/v1/entries/${paid.body.entryId}`)).status).toBe(409);
    expect((await ana.post(url).send(payment)).status).toBe(409);
  },

  "GET /v1/home/summary": async (ana, bia) => {
    const account = await ana.post("/v1/accounts").send({
      kind: "checking",
      name: "Conta do Início",
      openingBalance: 60_000,
    });
    expect(account.status).toBe(201);
    const today = todayInSaoPaulo();
    const entry = await ana.post("/v1/entries").send({
      kind: "expense",
      amount: 3_000,
      date: today,
      accountId: account.body.id,
      paid: false,
    });
    expect(entry.status).toBe(201);
    const own = await ana.get("/v1/home/summary");
    const other = await bia.get("/v1/home/summary");
    expect(own.status).toBe(200);
    expect(own.body).toMatchObject({ balance: 60_000, expense: 3_000, owed: 3_000 });
    expect(other.status).toBe(200);
    expect(other.body).toMatchObject({ balance: 0, expense: 0, owed: 0 });
  },

  "GET /v1/entries": async (ana, bia) => {
    const { entry, accountId } = await anaEntry(ana);
    const biaList = await bia.get("/v1/entries?trash=false");
    expect(biaList.status).toBe(200);
    expect(biaList.body.items.map((e: { id: string }) => e.id)).not.toContain(entry.id);
    const biaTrash = await bia.get("/v1/entries?trash=true");
    expect(biaTrash.body.items).toEqual([]);
    // A busca (RF-BUS-01) não acha o lançamento da Ana, nem pelo texto nem pelo valor.
    const secret = await ana.post("/v1/entries").send({
      kind: "expense",
      amount: 5_000,
      date: "2026-12-01",
      accountId,
      description: "Presente secreto",
    });
    expect(secret.status).toBe(201);
    const byText = await bia.get("/v1/entries?q=secreto");
    expect(byText.status).toBe(200);
    expect(byText.body.items.map((e: { id: string }) => e.id)).not.toContain(secret.body.id);
    const byAmount = await bia.get("/v1/entries?amountMin=5000&amountMax=5000");
    expect(byAmount.status).toBe(200);
    expect(byAmount.body.items.map((e: { id: string }) => e.id)).not.toContain(entry.id);
  },

  "GET /v1/entries/export": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const all = await bia.get("/v1/entries/export");
    expect(all.status).toBe(200);
    expect(all.text).not.toMatch(/Conta \d+/);
    const byAnaAccount = await bia.get(`/v1/entries/export?accountId=${accountId}`);
    expect(byAnaAccount.status).toBe(200);
    expect(byAnaAccount.text.trim().split("\r\n")).toHaveLength(1);
  },

  "GET /v1/entries/:id": async (ana, bia) => {
    const { entry } = await anaEntry(ana);
    const attempt = await bia.get(`/v1/entries/${entry.id}`);
    expect(attempt.status).toBe(404);
    expect(attempt.body.code).toBe("not_found");
  },

  "POST /v1/entries": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const anaFood = (await categoryTree(ana))[1]!;
    const onAnaAccount = await bia
      .post("/v1/entries")
      .send({ kind: "expense", amount: 1, date: "2026-12-01", accountId });
    expect(onAnaAccount.status).toBe(404);
    const biaAccount = await bia
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Da Bia", openingBalance: 0 });
    const withAnaCategory = await bia.post("/v1/entries").send({
      kind: "expense",
      amount: 1,
      date: "2026-12-01",
      accountId: biaAccount.body.id,
      categoryId: anaFood.id,
    });
    expect(withAnaCategory.status).toBe(404);
    const anaAccounts = await ana.get("/v1/accounts");
    expect(anaAccounts.body.items.find((a: { id: string }) => a.id === accountId).balance).toBe(
      95_000,
    );
    // A loja com o mesmo nome é outra na Bia: o nome só vale dentro do espaço de cada pessoa (#441).
    const sameStore = (user: TestUser, id: string) =>
      user.post("/v1/entries").send({
        kind: "expense",
        amount: 1,
        date: "2026-12-01",
        accountId: id,
        storeName: "Mercado da esquina",
      });
    const anaStore = (await sameStore(ana, accountId)).body.store as { id: string };
    const biaStore = (await sameStore(bia, biaAccount.body.id)).body.store as { id: string };
    expect(anaStore.id).toBeTruthy();
    expect(biaStore.id).toBeTruthy();
    expect(biaStore.id).not.toBe(anaStore.id);
  },

  "PATCH /v1/entries/:id": async (ana, bia) => {
    const { entry } = await anaEntry(ana);
    const attempt = await bia
      .patch(`/v1/entries/${entry.id}`)
      .send({ version: entry.version, amount: 1 });
    expect(attempt.status).toBe(404);
    // Nem a loja e os itens da compra (#441).
    const purchase = await bia.patch(`/v1/entries/${entry.id}`).send({
      version: entry.version,
      storeName: "Da Bia",
      items: [{ name: "Arroz", quantityMilli: 1_000, unitPrice: 100 }],
    });
    expect(purchase.status).toBe(404);
    expect((await ana.get(`/v1/entries/${entry.id}`)).body).toMatchObject({
      amount: 5_000,
      store: null,
      items: [],
      version: 1,
    });
  },

  "DELETE /v1/entries/:id": async (ana, bia) => {
    const { entry } = await anaEntry(ana);
    expect((await bia.del(`/v1/entries/${entry.id}`)).status).toBe(404);
    expect((await ana.get(`/v1/entries/${entry.id}`)).body.deleted).toBe(false);
  },

  "POST /v1/entries/:id/restore": async (ana, bia) => {
    const { entry } = await anaEntry(ana);
    expect((await ana.del(`/v1/entries/${entry.id}`)).status).toBe(204);
    expect((await bia.post(`/v1/entries/${entry.id}/restore`)).status).toBe(404);
    expect((await ana.get(`/v1/entries/${entry.id}`)).body.deleted).toBe(true);
  },

  "POST /v1/transfers": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const biaAccount = await bia
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Da Bia", openingBalance: 0 });
    // Nem tirar da conta da Ana, nem mandar para ela.
    for (const [from, to] of [
      [accountId, biaAccount.body.id],
      [biaAccount.body.id, accountId],
    ]) {
      const attempt = await bia
        .post("/v1/transfers")
        .send({ fromAccountId: from, toAccountId: to, amount: 1_000, date: "2026-12-01" });
      expect(attempt.status).toBe(404);
    }
    const anaAccounts = await ana.get("/v1/accounts");
    expect(anaAccounts.body.items.find((a: { id: string }) => a.id === accountId).balance).toBe(
      95_000,
    );
  },

  "PATCH /v1/transfers/:id": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const other = await ana
      .post("/v1/accounts")
      .send({ kind: "cash", name: `Carteira ${Date.now()}`, openingBalance: 0 });
    const transfer = await ana.post("/v1/transfers").send({
      fromAccountId: accountId,
      toAccountId: other.body.id,
      amount: 1_000,
      date: "2026-12-01",
    });
    expect(transfer.status).toBe(201);
    const attempt = await bia
      .patch(`/v1/transfers/${transfer.body.id}`)
      .send({ version: 1, amount: 1 });
    expect(attempt.status).toBe(404);
    expect((await ana.get(`/v1/entries/${transfer.body.id}`)).body.amount).toBe(1_000);
  },

  "POST /v1/accounts/:id/adjustments": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const attempt = await bia.post(`/v1/accounts/${accountId}/adjustments`).send({ balance: 1 });
    expect(attempt.status).toBe(404);
    const anaAccounts = await ana.get("/v1/accounts");
    expect(anaAccounts.body.items.find((a: { id: string }) => a.id === accountId).balance).toBe(
      95_000,
    );
  },

  "GET /v1/recurrences": async (ana, bia) => {
    const { recurrence } = await anaRecurrence(ana);
    // Filtrar pela recorrência da Ana não mostra os lançamentos dela.
    const path = `/v1/entries?recurrenceId=${recurrence.id}`;
    expect((await ana.get(path)).body.items).not.toEqual([]);
    const filtered = await bia.get(path);
    expect(filtered.status).toBe(200);
    expect(filtered.body.items).toEqual([]);
    const list = await bia.get("/v1/recurrences");
    expect(list.status).toBe(200);
    expect(list.body.items.map((r: { id: string }) => r.id)).not.toContain(recurrence.id);
  },

  "POST /v1/recurrences": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const attempt = await bia.post("/v1/recurrences").send({
      kind: "expense",
      amount: 1_000,
      accountId,
      frequency: "monthly",
      startDate: "2026-12-01",
    });
    expect(attempt.status).toBe(404);
  },

  "PATCH /v1/recurrences/:id": async (ana, bia) => {
    const { recurrence } = await anaRecurrence(ana);
    const attempt = await bia
      .patch(`/v1/recurrences/${recurrence.id}`)
      .send({ version: 1, from: recurrence.startDate, amount: 1 });
    expect(attempt.status).toBe(404);
    const list = await ana.get("/v1/recurrences");
    expect(list.body.items.find((r: { id: string }) => r.id === recurrence.id).amount).toBe(9_900);
  },

  "GET /v1/recurrences/subscriptions": async (ana, bia) => {
    const { recurrence } = await anaRecurrence(ana);
    const list = await bia.get("/v1/recurrences/subscriptions");
    expect(list.status).toBe(200);
    expect(list.body.items.map((r: { id: string }) => r.id)).not.toContain(recurrence.id);
  },

  "PATCH /v1/recurrences/:id/subscription": async (ana, bia) => {
    const { recurrence } = await anaRecurrence(ana);
    const attempt = await bia
      .patch(`/v1/recurrences/${recurrence.id}/subscription`)
      .send({ version: 1, isSubscription: false });
    expect(attempt.status).toBe(404);
    const list = await ana.get("/v1/recurrences/subscriptions");
    expect(list.body.items.map((r: { id: string }) => r.id)).toContain(recurrence.id);
  },

  "GET /v1/recurrences/subscriptions/suggestions": async (ana, bia) => {
    const { key } = await anaImportedSubscription(ana);
    expect(await suggestionKeys(ana)).toEqual([key]);
    const list = await bia.get("/v1/recurrences/subscriptions/suggestions");
    expect(list.status).toBe(200);
    expect(list.body.items).toEqual([]);
  },

  "POST /v1/recurrences/subscriptions/suggestions/accept": async (ana, bia) => {
    const { key } = await anaImportedSubscription(ana);
    const attempt = await bia
      .post("/v1/recurrences/subscriptions/suggestions/accept")
      .send({ key });
    expect(attempt.status).toBe(404);
    expect((await bia.get("/v1/recurrences")).body.items).toEqual([]);
    expect(await suggestionKeys(ana)).toEqual([key]);
  },

  "POST /v1/recurrences/subscriptions/suggestions/dismiss": async (ana, bia) => {
    const { key } = await anaImportedSubscription(ana);
    // O "não é" da Bia vale só para o espaço dela.
    const attempt = await bia
      .post("/v1/recurrences/subscriptions/suggestions/dismiss")
      .send({ key });
    expect(attempt.status).toBe(204);
    expect(await suggestionKeys(ana)).toEqual([key]);
  },

  "DELETE /v1/recurrences/:id": async (ana, bia) => {
    const { recurrence } = await anaRecurrence(ana);
    expect((await bia.del(`/v1/recurrences/${recurrence.id}`)).status).toBe(404);
    const list = await ana.get("/v1/recurrences");
    expect(list.body.items.map((r: { id: string }) => r.id)).toContain(recurrence.id);
  },

  "POST /v1/diagnosis": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const before = await ana.get("/v1/recurrences");
    const attempt = await bia.post("/v1/diagnosis").send({
      goal: "car",
      durationSeconds: 30,
      accountId,
      incomes: [{ amount: 100_000, dayOfMonth: 5 }],
      fixedExpenses: [],
      debts: [],
    });
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/recurrences")).body.items).toHaveLength(before.body.items.length);
  },

  "GET /v1/debts": async (ana, bia) => {
    const created = await ana
      .post("/v1/diagnosis")
      .set("Idempotency-Key", randomUUID())
      .send({
        goal: "car",
        durationSeconds: 30,
        incomes: [],
        fixedExpenses: [],
        debts: [
          {
            kind: "other",
            monthlyPayment: 500,
            remainingInstallments: 2,
            remainingPrincipal: null,
            monthlyRate: null,
          },
        ],
      });
    expect(created.status).toBe(201);
    const own = await ana.get("/v1/debts");
    expect(own.status).toBe(200);
    expect(own.body.debts).toHaveLength(1);
    expect(own.body.debts[0]).toMatchObject({ estimatedMonthlyInterest: null, incomeShare: null });
    const other = await bia.get("/v1/debts");
    expect(other.status).toBe(200);
    expect(other.body.debts).toEqual([]);
  },

  "GET /v1/net-worth": async (ana, bia) => {
    const created = await ana
      .post("/v1/net-worth/items")
      .send({ kind: "asset", name: "Carro da Ana", value: 3_000_000 });
    expect(created.status).toBe(201);
    const other = await bia.get("/v1/net-worth");
    expect(other.status).toBe(200);
    expect(other.body).toMatchObject({ netWorth: 0, assets: [], investments: [] });
  },

  "GET /v1/net-worth/runway": async (ana, bia) => {
    const created = await ana
      .post("/v1/net-worth/items")
      .send({ kind: "investment", name: "Reserva da Ana", value: 3_000_000 });
    expect(created.status).toBe(201);
    expect((await ana.get("/v1/net-worth/runway")).body.reserve).toBe(3_000_000);
    const other = await bia.get("/v1/net-worth/runway");
    expect(other.status).toBe(200);
    expect(other.body).toMatchObject({ reserve: 0, monthlyExpense: 0, covers: null });
  },

  "POST /v1/net-worth/items": async (ana, bia) => {
    const created = await bia
      .post("/v1/net-worth/items")
      .send({ kind: "investment", name: "Tesouro da Bia", value: 100_000 });
    expect(created.status).toBe(201);
    const own = await ana.get("/v1/net-worth");
    expect(own.body.investments).toEqual([]);
    expect(own.body.have.investments).toBe(0);
  },

  "PATCH /v1/net-worth/items/:id": async (ana, bia) => {
    const created = await ana
      .post("/v1/net-worth/items")
      .send({ kind: "asset", name: "Moto da Ana", value: 900_000 });
    expect(created.status).toBe(201);
    const attempt = await bia
      .patch(`/v1/net-worth/items/${created.body.id}`)
      .send({ version: 1, archived: true });
    expect(attempt.status).toBe(404);
    const own = await ana.get("/v1/net-worth");
    expect(own.body.assets).toMatchObject([{ id: created.body.id, archived: false, version: 1 }]);
  },

  "GET /v1/budgets/:month": async (ana, bia) => {
    await anaBudget(ana, "2026-06");
    const attempt = await bia.get("/v1/budgets/2026-06");
    expect(attempt.status).toBe(200);
    expect(attempt.body).toMatchObject({ exists: false, categories: [] });
    expect(attempt.body.free.committed).toBe(0);
  },

  "PUT /v1/budgets/:month": async (ana, bia) => {
    const { categoryId } = await anaBudget(ana, "2026-06");
    const attempt = await bia
      .put("/v1/budgets/2026-06")
      .send({ limits: [{ categoryId, amount: 1 }] });
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/budgets/2026-06")).body.categories[0].limit).toBe(30_000);
  },

  "POST /v1/budgets/:month/copy": async (ana, bia) => {
    await anaBudget(ana, "2026-06");
    expect((await bia.post("/v1/budgets/2026-07/copy")).status).toBe(404);
    expect((await ana.get("/v1/budgets/2026-07")).body.exists).toBe(false);
  },

  "GET /v1/budgets/:month/suggestion": async (ana, bia) => {
    await anaBudget(ana, "2026-06");
    const attempt = await bia.get("/v1/budgets/2026-07/suggestion");
    expect(attempt.status).toBe(200);
    expect(attempt.body.categories).toEqual([]);
    expect((await ana.get("/v1/budgets/2026-07/suggestion")).body.categories).toHaveLength(1);
  },

  "GET /v1/cash-flow": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const attempt = await bia.get("/v1/cash-flow");
    expect(attempt.status).toBe(200);
    expect(attempt.body).toMatchObject({ accountIds: [], days: [], opening: 0 });
    expect((await ana.get("/v1/cash-flow")).body.accountIds).toContain(accountId);
  },

  "GET /v1/reports/:month": async (ana, bia) => {
    const { categoryId } = await anaBudget(ana, "2026-06");
    const { tag } = await anaTag(ana);
    const { accountId } = await anaEntry(ana);
    expect((await ana.get("/v1/reports/2026-06")).body.byCategory.total).toBe(5_000);
    const attempt = await bia.get("/v1/reports/2026-06");
    expect(attempt.status).toBe(200);
    expect(attempt.body).toMatchObject({ byCategory: { total: 0, categories: [] }, biggest: [] });
    // Filtrar pelo que é da Ana responde como se não existisse.
    expect((await bia.get(`/v1/reports/2026-06?categoryId=${categoryId}`)).status).toBe(404);
    expect((await bia.get(`/v1/reports/2026-12?tagId=${tag.id}`)).status).toBe(404);
    expect((await bia.get(`/v1/reports/2026-12?accountId=${accountId}`)).status).toBe(404);
    expect((await bia.get(`/v1/reports/2026-12?cardId=${accountId}`)).status).toBe(404);
  },

  "GET /v1/reports/:month/closing": async (ana, bia) => {
    await anaEntry(ana);
    expect((await ana.get("/v1/reports/2026-12/closing")).body.expense).toBe(5_000);
    const attempt = await bia.get("/v1/reports/2026-12/closing");
    expect(attempt.status).toBe(200);
    expect(attempt.body).toMatchObject({ income: 0, expense: 0, topCategories: [] });
  },

  "GET /v1/alerts": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const spend = await ana.post("/v1/entries").send({
      kind: "expense",
      amount: 500_000,
      date: new Date().toISOString().slice(0, 10),
      accountId,
    });
    expect(spend.status).toBe(201);
    expect((await ana.get("/v1/alerts")).body.items[0].kind).toBe("negative_balance");
    const attempt = await bia.get("/v1/alerts");
    expect(attempt.status).toBe(200);
    expect(attempt.body.items).toEqual([]);
  },

  "POST /v1/imports": async (ana, bia) => {
    const { accountId } = await anaEntry(ana);
    const attempt = await bia
      .post("/v1/imports")
      .field("accountId", accountId)
      .attach("file", Buffer.from(IMPORT_CSV), "extrato.csv");
    expect(attempt.status).toBe(404);
  },

  "GET /v1/imports/:id": async (ana, bia) => {
    const id = await anaImport(ana);
    expect((await bia.get(`/v1/imports/${id}`)).status).toBe(404);
    expect((await ana.get(`/v1/imports/${id}`)).status).toBe(200);
  },

  "POST /v1/imports/:id/confirm": async (ana, bia) => {
    const id = await anaImport(ana);
    expect((await bia.post(`/v1/imports/${id}/confirm`).send({ version: 1 })).status).toBe(404);
    expect((await ana.get(`/v1/imports/${id}`)).body.status).toBe("preview");
  },

  "GET /v1/category-rules": async (ana, bia) => {
    await anaRule(ana);
    expect((await bia.get("/v1/category-rules")).body.items).toEqual([]);
  },

  "POST /v1/category-rules": async (ana, bia) => {
    const { categoryId } = await anaRule(ana);
    const attempt = await bia.post("/v1/category-rules").send({ pattern: "outra", categoryId });
    expect(attempt.status).toBe(404);
  },

  "PATCH /v1/category-rules/:id": async (ana, bia) => {
    const { id } = await anaRule(ana);
    const attempt = await bia.patch(`/v1/category-rules/${id}`).send({ version: 1, pattern: "zz" });
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/category-rules")).body.items[0].pattern).toBe("mercado");
  },

  "DELETE /v1/category-rules/:id": async (ana, bia) => {
    const { id } = await anaRule(ana);
    expect((await bia.del(`/v1/category-rules/${id}`)).status).toBe(404);
    expect((await ana.get("/v1/category-rules")).body.items).toHaveLength(1);
  },
  "GET /v1/goal": async (ana, bia) => {
    await anaGoal(ana);
    const res = await bia.get("/v1/goal");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ goal: null });
  },

  "POST /v1/goal": async (ana, bia) => {
    const { goal } = await anaGoal(ana);
    // A Bia cria a meta dela: a da Ana não conta como "já existe".
    const own = await bia
      .post("/v1/goal")
      .send({ kind: "real_estate", target: 1_000, desiredMonth: todayInSaoPaulo().slice(0, 7) });
    expect(own.status).toBe(201);
    expect(own.body.id).not.toBe(goal.id);
    expect((await ana.get("/v1/goal")).body.goal).toMatchObject({ id: goal.id, kind: "car" });
  },

  "PATCH /v1/goal": async (ana, bia) => {
    const { goal } = await anaGoal(ana);
    const attempt = await bia.patch("/v1/goal").send({ version: goal.version, target: 1 });
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/goal")).body.goal).toMatchObject({ target: 5_000_000 });
  },

  "DELETE /v1/goal": async (ana, bia) => {
    const { goal } = await anaGoal(ana);
    expect((await bia.del("/v1/goal")).status).toBe(404);
    expect((await ana.get("/v1/goal")).body.goal).toMatchObject({ id: goal.id });
  },

  "GET /v1/goal/contributions": async (ana, bia) => {
    await anaGoal(ana);
    expect((await bia.get("/v1/goal/contributions")).status).toBe(404);
  },

  "POST /v1/goal/contributions": async (ana, bia) => {
    await anaGoal(ana);
    // Sem meta própria, a Bia não aporta na meta da Ana.
    const attempt = await bia
      .post("/v1/goal/contributions")
      .send({ date: todayInSaoPaulo(), amount: 1 });
    expect(attempt.status).toBe(404);
    expect((await ana.get("/v1/goal/contributions")).body.items).toHaveLength(1);
  },

  "DELETE /v1/goal/contributions/:id": async (ana, bia) => {
    const { contributionId } = await anaGoal(ana);
    expect((await bia.del(`/v1/goal/contributions/${contributionId}`)).status).toBe(404);
    expect((await ana.get("/v1/goal/contributions")).body.items).toHaveLength(1);
  },

  "GET /v1/plan": async (ana, bia) => {
    await anaGoal(ana);
    // Rendendo 3% ao mês, o aporte da Ana chega ao bem só juntando: "juntar" pode ser escolhido.
    const chosen = await ana
      .post("/v1/plan")
      .send({ path: "savings", inputs: { savingsRate: 300 } });
    expect(chosen.status, JSON.stringify(chosen.body)).toBe(201);
    const res = await bia.get("/v1/plan");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ plan: null });
  },

  "GET /v1/plan/income": async (ana, bia) => {
    const account = await ana
      .post("/v1/accounts")
      .send({ kind: "checking", name: "Banco da Ana", openingBalance: 0 });
    const salary = await ana.post("/v1/recurrences").send({
      kind: "income",
      amount: 520_000,
      accountId: account.body.id,
      frequency: "monthly",
      startDate: todayInSaoPaulo(),
    });
    expect(salary.status, JSON.stringify(salary.body)).toBe(201);
    expect((await ana.get("/v1/plan/income")).body).toEqual({ monthlyIncome: 520_000 });
    const other = await bia.get("/v1/plan/income");
    expect(other.status).toBe(200);
    expect(other.body).toEqual({ monthlyIncome: 0 });
  },

  "POST /v1/plan": async (ana, bia) => {
    await anaGoal(ana);
    // Sem meta própria, a Bia não escolhe plano na meta da Ana.
    expect((await bia.post("/v1/plan").send({ path: "savings" })).status).toBe(404);
    expect((await ana.get("/v1/plan")).body.plan).toBeNull();
  },

  "POST /v1/plan/compare": async (ana, bia) => {
    await anaGoal(ana);
    // A Bia não tem meta: o comparador não usa a meta da Ana.
    const res = await bia.post("/v1/plan/compare").send({});
    expect(res.status).toBe(404);
    expect((await ana.post("/v1/plan/compare").send({})).status).toBe(200);
  },

  "GET /v1/partner-leads": async (ana, bia) => {
    const { leadId } = await anaLead(ana);
    expect((await bia.get("/v1/partner-leads")).body).toEqual({ items: [] });
    expect((await ana.get("/v1/partner-leads")).body.items).toMatchObject([{ id: leadId }]);
  },

  "GET /v1/partner-leads/preview": async (ana, bia) => {
    await anaLead(ana);
    const res = await bia.get("/v1/partner-leads/preview");
    expect(res.status).toBe(404);
    expect(res.text).not.toContain("Ana Teste");
  },

  "POST /v1/partner-leads": async (ana, bia) => {
    const { body } = await anaLead(ana);
    const sent = t.mailer.partnerLeads.length;
    // O plano é o da Ana: a Bia não manda pedido com ele, com ou sem plano próprio.
    expect((await bia.post("/v1/partner-leads").send(body)).status).toBe(404);
    await anaLead(bia);
    expect((await bia.post("/v1/partner-leads").send(body)).status).toBe(409);
    expect(t.mailer.partnerLeads).toHaveLength(sent + 1);
    expect((await ana.get("/v1/partner-leads")).body.items).toHaveLength(1);
  },

  "POST /v1/partner-leads/:id/revoke": async (ana, bia) => {
    const { leadId } = await anaLead(ana);
    expect((await bia.post(`/v1/partner-leads/${leadId}/revoke`).send({})).status).toBe(404);
    expect((await ana.get("/v1/partner-leads")).body.items).toMatchObject([{ revokedAt: null }]);
  },

  "GET /v1/lessons": async (ana, bia) => {
    await ana.put("/v1/lessons/interest/completion");
    expect(await lessonsDone(ana)).toEqual(["interest"]);
    expect(await lessonsDone(bia)).toEqual([]);
  },

  "PUT /v1/lessons/:lesson/completion": async (ana, bia) => {
    expect((await bia.put("/v1/lessons/bid/completion")).status).toBe(200);
    expect(await lessonsDone(ana)).not.toContain("bid");
  },

  "DELETE /v1/lessons/:lesson/completion": async (ana, bia) => {
    await ana.put("/v1/lessons/financing/completion");
    expect((await bia.del("/v1/lessons/financing/completion")).status).toBe(204);
    expect(await lessonsDone(ana)).toContain("financing");
  },

  "GET /v1/premium": async (ana, bia) => {
    await ana.put("/v1/premium/interest").send({ plan: "ai" });
    expect((await ana.get("/v1/premium")).body.interestedThisMonth).toBe(true);
    expect((await bia.get("/v1/premium")).body.interestedThisMonth).toBe(false);
  },

  "PUT /v1/premium/interest": async (ana, bia) => {
    expect((await bia.put("/v1/premium/interest").send({ plan: "ai" })).status).toBe(200);
    expect((await ana.get("/v1/premium")).body.interestedThisMonth).toBe(false);
  },

  "GET /v1/assistant/conversations": async (ana, bia) => {
    const id = await anaConversation(ana);
    const biaList = await bia.get("/v1/assistant/conversations");
    expect(biaList.status).toBe(200);
    expect(biaList.body.items.map((c: { id: string }) => c.id)).not.toContain(id);
  },

  "POST /v1/assistant/conversations": async (ana, bia) => {
    const created = await bia.post("/v1/assistant/conversations");
    expect(created.status).toBe(201);
    const anaList = await ana.get("/v1/assistant/conversations");
    expect(anaList.body.items.map((c: { id: string }) => c.id)).not.toContain(created.body.id);
  },

  "GET /v1/assistant/conversations/:id": async (ana, bia) => {
    const id = await anaConversation(ana);
    const attempt = await bia.get(`/v1/assistant/conversations/${id}`);
    expect(attempt.status).toBe(404);
    expect(JSON.stringify(attempt.body)).not.toContain("pergunta da Ana");
  },

  "POST /v1/assistant/conversations/:id/messages": async (ana, bia) => {
    const id = await anaConversation(ana);
    const attempt = await bia
      .post(`/v1/assistant/conversations/${id}/messages`)
      .send({ text: "mensagem da Bia na conversa da Ana" });
    expect(attempt.status).toBe(404);
    expect((await ana.get(`/v1/assistant/conversations/${id}`)).body.messageCount).toBe(2);
  },

  "DELETE /v1/assistant/conversations/:id": async (ana, bia) => {
    const id = await anaConversation(ana);
    expect((await bia.del(`/v1/assistant/conversations/${id}`)).status).toBe(404);
    expect((await ana.get(`/v1/assistant/conversations/${id}`)).status).toBe(200);
  },

  "POST /v1/assistant/entry-proposals/confirm": async (ana, bia) => {
    const url = "/v1/assistant/entry-proposals/confirm";
    const { accountId } = await anaEntry(ana);
    const anaFood = (await categoryTree(ana))[1]!;
    const before = (await ana.get("/v1/entries")).body.items.length;
    const body = { amount: 4_000, date: "2026-12-01" };
    const onAnaAccount = await bia
      .post(url)
      .set("Idempotency-Key", randomUUID())
      .send({ ...body, accountId });
    expect(onAnaAccount.status).toBe(404);
    const biaAccount = await bia
      .post("/v1/accounts")
      .send({ kind: "cash", name: "Da Bia", openingBalance: 0 });
    const withAnaCategory = await bia
      .post(url)
      .set("Idempotency-Key", randomUUID())
      .send({ ...body, accountId: biaAccount.body.id, categoryId: anaFood.id });
    expect(withAnaCategory.status).toBe(404);
    expect((await ana.get("/v1/entries")).body.items).toHaveLength(before);
  },

  "GET /v1/admin/me": adminOnly("get", "/v1/admin/me"),
  "GET /v1/admin/conversation-sample": adminOnly("get", "/v1/admin/conversation-sample"),
  "POST /v1/admin/me/email/reveal": adminOnly("post", "/v1/admin/me/email/reveal"),
  "POST /v1/admin/second-factor": adminOnly("post", "/v1/admin/second-factor", { code: "123456" }),
  "POST /v1/admin/second-factor/setup": adminOnly("post", "/v1/admin/second-factor/setup", {
    setupCode: "AAAA",
  }),
  "POST /v1/admin/second-factor/confirm": adminOnly("post", "/v1/admin/second-factor/confirm", {
    code: "123456",
  }),
  "GET /v1/admin/metrics": adminOnly("get", "/v1/admin/metrics"),
  "GET /v1/admin/partner-leads": adminOnly("get", "/v1/admin/partner-leads"),
  "PATCH /v1/admin/partner-leads/:id": async (ana, bia) => {
    const { leadId } = await anaLead(ana);
    await adminOnly("patch", `/v1/admin/partner-leads/${leadId}`, { status: "contracted" })(
      ana,
      bia,
      t,
    );
    const lead = await t.prisma.partnerLead.findUniqueOrThrow({ where: { id: leadId } });
    expect(lead.status).toBe("sent");
  },
  "GET /v1/admin/partners": adminOnly("get", "/v1/admin/partners"),
  "POST /v1/admin/partners": adminOnly("post", "/v1/admin/partners", { key: "x" }),
  "PATCH /v1/admin/partners/:id": adminOnly(
    "patch",
    "/v1/admin/partners/0190f0f0-0000-7000-8000-000000000000",
    { name: "X" },
  ),
  "PUT /v1/admin/partners/:id/terms": adminOnly(
    "put",
    "/v1/admin/partners/0190f0f0-0000-7000-8000-000000000000/terms",
    {},
  ),
  "GET /v1/index": async (ana, bia) => {
    await anaEntry(ana);
    await anaGoal(ana);
    const theirs = (await ana.get("/v1/index")).body;
    expect(theirs.factors.find((f: { key: string }) => f.key === "goal").available).toBe(true);
    // A Bia não vê o lançamento, a conta nem a meta da Ana: nada conta para ela.
    const res = await bia.get("/v1/index");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: "notEnoughData", reason: "tooNew" });
    expect(res.body.factors.every((f: { available: boolean }) => !f.available)).toBe(true);
  },
};

interface Route {
  key: string;
  method: string;
  path: string;
  isPublic: boolean;
}

/** Todas as rotas registradas no Nest, com o prefixo `/v1` e a marca de pública ou fechada. */
function discoverRoutes(app: TestApp["app"]): Route[] {
  const routes: Route[] = [];
  for (const moduleRef of app.get(ModulesContainer).values()) {
    for (const wrapper of moduleRef.controllers.values()) {
      const controller = wrapper.metatype as (new (...args: never[]) => unknown) | null;
      if (!controller) continue;
      const base = String(Reflect.getMetadata(PATH_METADATA, controller) ?? "");
      const classPublic = Reflect.getMetadata(IS_PUBLIC, controller) === true;
      const proto = controller.prototype as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        if (name === "constructor" || typeof handler !== "function") continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
        if (method === undefined) continue;
        const sub = String(Reflect.getMetadata(PATH_METADATA, handler) ?? "");
        const joined = ["v1", base, sub]
          .flatMap((part) => part.split("/"))
          .filter(Boolean)
          .join("/");
        const verb = RequestMethod[method];
        const route = `/${joined}`;
        routes.push({
          key: `${verb} ${route}`,
          method: verb,
          path: route,
          isPublic: classPublic || Reflect.getMetadata(IS_PUBLIC, handler) === true,
        });
      }
    }
  }
  return routes;
}

describe("outro usuário não acessa (RNF-SEG-13, RNF-SEG-14)", () => {
  for (const [key, run] of Object.entries(cases)) {
    it(`${key}: a Bia não vê nem mexe no que é da Ana`, async () => {
      const ana = await t.signIn("ana");
      const bia = await t.signIn("bia");
      await run(ana, bia, t);
    });
  }

  it("toda rota fechada tem um caso aqui, e todo caso aponta para uma rota que existe", () => {
    const routes = discoverRoutes(t.app);
    expect(routes.length).toBeGreaterThan(0);
    const closed = routes.filter((r) => !r.isPublic).map((r) => r.key);
    const missing = closed.filter((key) => !(key in cases));
    const stale = Object.keys(cases).filter((key) => !closed.includes(key));
    expect({ missing, stale }).toEqual({ missing: [], stale: [] });
  });

  it("sem login, toda rota fechada responde 401", async () => {
    const closed = discoverRoutes(t.app).filter((r) => !r.isPublic);
    for (const route of closed) {
      const url = route.path.replace(/:\w+/g, "0190f0f0-0000-7000-8000-000000000000");
      const verb = route.method.toLowerCase() as "get" | "post" | "delete" | "put" | "patch";
      const res = await t
        .http()
        [verb](url)
        .set("X-Requested-With", "rumo")
        .set("X-Forwarded-For", freshIp());
      expect({ route: route.key, status: res.status, code: res.body.code }).toEqual({
        route: route.key,
        status: 401,
        code: "unauthenticated",
      });
    }
  });

  it("IDs das tabelas são UUID, nunca sequenciais", () => {
    // Eventos de uso nunca saem pela API (só métricas internas), então podem ser sequenciais.
    const allowedSequential = new Set(["UsageEvent"]);
    const schemaDir = path.resolve(__dirname, "../prisma/schema");
    const offenders: string[] = [];
    for (const file of readdirSync(schemaDir).filter((f) => f.endsWith(".prisma"))) {
      let model = "";
      for (const line of readFileSync(path.join(schemaDir, file), "utf8").split("\n")) {
        const header = /^model\s+(\w+)/.exec(line);
        if (header) model = header[1] ?? "";
        // Vale `uuid(...)` gerado ou coluna `@db.Uuid` (ex.: id que é o mesmo da tabela dona, como no cartão).
        const isUuid = /uuid\(/.test(line) || /@db\.Uuid\b/.test(line);
        if (/\s@id\b/.test(line) && !isUuid && !allowedSequential.has(model)) {
          offenders.push(`${model}: ${line.trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
