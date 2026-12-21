import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { addMonthsCivil, firstOfMonth, todayInSaoPaulo } from "../src/common/civil-date";
import { MailDeliveryError } from "../src/mail/mailer";
import { listOpenLeads, setLeadStatus } from "../src/partners/lead-status";
import { loadPartners } from "../src/partners/load-partners";
import { PartnerLeadsService } from "../src/partners/partner-leads.service";
import type { PartnerLeadPreview, PartnerLeadView } from "../src/partners/partner-leads.service";
import {
  LEAD_STATUS_TEXTS,
  PARTNER_CONSENT_VERSION,
  PARTNER_LEAD_TEXTS as T,
} from "../src/partners/partner-leads.texts";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Encaminhamento ao parceiro (M4-12, RF-PAR-02, 03, RNF-SEG-33). Parceiros fictícios e e-mail na memória.
// "Outro usuário não acessa" fica no ownership.test.ts.

let t: TestApp;
let usage: UsageEventsService;
const partnersFile: unknown = JSON.parse(
  readFileSync(path.resolve(__dirname, "../prisma/data/partners.test.json"), "utf8"),
);
const TO = "consorcio@parceiro.test";

const clean = async () => {
  await t.prisma.partnerLead.deleteMany();
  await t.prisma.partnerConsent.deleteMany();
  await t.prisma.partner.deleteMany();
};

beforeAll(async () => {
  t = await startTestApp();
  usage = new UsageEventsService(t.prisma);
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await clean();
  t.mailer.partnerLeads.length = 0;
  await loadPartners(t.prisma, partnersFile, { production: false, today: "2026-12-01" });
});
afterAll(async () => {
  await clean();
  await t.close();
});

const partner = (key = "teste-consorcio") => t.prisma.partner.findUniqueOrThrow({ where: { key } });

async function choosePlan(user: TestUser, body: Record<string, unknown>): Promise<string> {
  const plan = await user.post("/v1/plan").send(body);
  expect(plan.status, JSON.stringify(plan.body)).toBe(201);
  return plan.body.id as string;
}

async function setName(user: TestUser, name: string | null) {
  const { version } = (await user.get("/v1/me/profile")).body as { version: number };
  const res = await user.patch("/v1/me/profile").send({ version, name });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
}

/** Pessoa com nome, meta de R$ 50 mil e o consórcio escolhido. */
async function ready(label = "ana", name: string | null = "Ana Teste") {
  const user = await t.signIn(label);
  if (name) await setName(user, name);
  const goal = await user.post("/v1/goal").send({
    kind: "car",
    target: 5_000_000,
    initial: 1_000_000,
    desiredMonth: addMonthsCivil(todayInSaoPaulo(), 24).slice(0, 7),
  });
  expect(goal.status).toBe(201);
  const planId = await choosePlan(user, { path: "consortium", partnerId: (await partner()).id });
  return { user, planId };
}

const send = (user: TestUser, planId: string, share = {}, extra = {}) =>
  user
    .post("/v1/partner-leads")
    .send({ planId, accepted: true, consentVersion: PARTNER_CONSENT_VERSION, share, ...extra });
const list = async (user: TestUser) =>
  (await user.get("/v1/partner-leads")).body.items as PartnerLeadView[];
const failNext = () =>
  vi
    .spyOn(t.mailer, "sendPartnerLead")
    .mockRejectedValueOnce(new MailDeliveryError(500, "internal_server_error"));

/** Renda de R$ 4.000 por mês, recorrente, e duas dívidas (uma sem o saldo). */
async function addIncomeAndDebts(user: TestUser, unknownPrincipal = true) {
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Conta", openingBalance: 0 });
  const recurrence = await user.post("/v1/recurrences").send({
    kind: "income",
    amount: 400_000,
    accountId: account.body.id,
    frequency: "monthly",
    startDate: firstOfMonth(addMonthsCivil(todayInSaoPaulo(), 1)),
  });
  expect(recurrence.status, JSON.stringify(recurrence.body)).toBe(201);
  await user.get("/v1/goal");
  const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
  const debt = { spaceId, kind: "personal_loan", remainingInstallments: 10 } as const;
  await t.prisma.debt.createMany({
    data: [
      {
        ...debt,
        description: "Empréstimo do tio",
        monthlyPayment: 30_000n,
        remainingPrincipal: 250_000n,
      },
      { ...debt, monthlyPayment: 20_000n, remainingPrincipal: unknownPrincipal ? null : 150_000n },
    ],
  });
}

describe("antes de enviar (RF-PAR-02)", () => {
  it("mostra para quem vai, cada dado com o valor e o texto do aceite, sem gravar nem mandar nada", async () => {
    const { user, planId } = await ready();
    const res = await user.get("/v1/partner-leads/preview");
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const preview = res.body as PartnerLeadPreview;
    expect(preview).toMatchObject({
      planId,
      partner: { name: "Consórcio Teste (fictício)", fictitious: true },
      partnerAvailable: true,
      data: {
        name: "Ana Teste",
        contact: user.email,
        goalValue: 5_000_000,
        income: null,
        debts: { count: 0, monthlyPayment: 0, remainingPrincipal: 0 },
      },
      consent: { version: PARTNER_CONSENT_VERSION },
      openLead: null,
    });
    expect(preview.consent.text).toContain("Consórcio Teste (fictício)");
    expect(preview.consent.revokeNotice).toContain("já recebeu não é apagado");
    // O e-mail do parceiro é interno.
    expect(res.text).not.toContain(TO);
    expect(await t.prisma.partnerConsent.count()).toBe(0);
    expect(t.mailer.partnerLeads).toHaveLength(0);
  });

  it("sem plano, ou com o plano de juntar, não há parceiro para falar", async () => {
    const user = await t.signIn("ana");
    expect((await user.get("/v1/partner-leads/preview")).status).toBe(404);
    const { user: saver } = await ready("bia");
    const planId = await choosePlan(saver, { path: "savings" });
    for (const res of [await saver.get("/v1/partner-leads/preview"), await send(saver, planId)]) {
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("plan_without_partner");
    }
  });

  it("sem aceite explícito, com texto antigo ou com o plano trocado, nada é enviado", async () => {
    const { user, planId } = await ready();
    expect((await send(user, planId, {}, { accepted: false })).status).toBe(400);
    expect((await send(user, planId, {}, { accepted: undefined })).status).toBe(400);
    // Campo a mais, como um valor vindo do aparelho, é recusado.
    expect((await send(user, planId, {}, { cpf: "52998224725" })).status).toBe(400);

    const old = await send(user, planId, {}, { consentVersion: "2020-01-01" });
    expect([old.status, old.body.code]).toEqual([409, "consent_text_changed"]);

    const financing = await partner("teste-financiamento");
    await choosePlan(user, { path: "financing_sac", partnerId: financing.id });
    const changed = await send(user, planId);
    expect([changed.status, changed.body.code]).toEqual([409, "plan_changed"]);

    expect(await t.prisma.partnerLead.count()).toBe(0);
    expect(t.mailer.partnerLeads).toHaveLength(0);
  });

  it("falta de nome, de renda marcada ou de contato do parceiro tem mensagem própria", async () => {
    const { user, planId } = await ready("ana", null);
    expect((await send(user, planId)).body.code).toBe("name_required");
    await setName(user, "Ana Teste");
    expect((await send(user, planId, { income: true })).body.code).toBe("income_missing");
    await t.prisma.partner.updateMany({ data: { contactEmail: null } });
    expect((await send(user, planId)).body.code).toBe("partner_unavailable");
    expect((await user.get("/v1/partner-leads/preview")).body.partnerAvailable).toBe(false);
    await t.prisma.partner.updateMany({ data: { contactEmail: TO, archivedAt: new Date() } });
    expect((await send(user, planId)).body.code).toBe("partner_unavailable");
    expect(t.mailer.partnerLeads).toHaveLength(0);
  });
});

describe("envio (RF-PAR-03, RNF-SEG-33)", () => {
  it("por padrão vão só nome, contato e valor da meta, mesmo com renda e dívidas registradas", async () => {
    const { user, planId } = await ready();
    await addIncomeAndDebts(user);
    const res = await send(user, planId);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const data = {
      name: "Ana Teste",
      contact: user.email,
      goalValue: 5_000_000,
      income: null,
      debts: null,
    };
    expect(res.body).toMatchObject({
      status: "sent",
      items: ["name", "contact", "goal_value"],
      data,
      revokedAt: null,
    });
    expect(res.body.sentAt).not.toBeNull();
    expect(t.mailer.partnerLeads).toEqual([
      {
        to: TO,
        lead: { reference: res.body.id, partnerName: "Consórcio Teste (fictício)", ...data },
        deliveryKey: `partner-lead/${res.body.id}`,
      },
    ]);
    expect(await list(user)).toEqual([res.body]);
  });

  it("renda e dívidas vão só quando marcadas, cada uma por si, e das dívidas só o total", async () => {
    const { user, planId } = await ready();
    await addIncomeAndDebts(user);
    const onlyDebts = await send(user, planId, { debts: true });
    expect(onlyDebts.status, JSON.stringify(onlyDebts.body)).toBe(201);
    expect(onlyDebts.body.items).toEqual(["name", "contact", "goal_value", "debts"]);
    expect(onlyDebts.body.data).toMatchObject({
      income: null,
      debts: { count: 2, monthlyPayment: 50_000, remainingPrincipal: null },
    });
    expect(JSON.stringify(t.mailer.partnerLeads)).not.toContain("tio");

    const { user: bia, planId: biaPlan } = await ready("bia", "Bia Teste");
    await addIncomeAndDebts(bia, false);
    const both = await send(bia, biaPlan, { income: true, debts: true });
    expect(both.body.data).toMatchObject({
      income: 400_000,
      debts: { count: 2, monthlyPayment: 50_000, remainingPrincipal: 400_000 },
    });
  });

  it("guarda o aceite com itens e versão, e o que foi enviado fica cifrado no banco", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    const consent = await t.prisma.partnerConsent.findFirstOrThrow({ where: { userId: user.id } });
    expect(consent).toMatchObject({
      partnerId: (await partner()).id,
      items: ["name", "contact", "goal_value"],
      textVersion: PARTNER_CONSENT_VERSION,
      revokedAt: null,
    });
    const lead = await t.prisma.partnerLead.findUniqueOrThrow({ where: { id: body.id } });
    expect(lead).toMatchObject({ planId, consentId: consent.id, path: "consortium" });
    const raw = Buffer.from(lead.payloadCiphertext).toString("latin1");
    expect(raw).not.toContain("Ana Teste");
    expect(raw).not.toContain(user.email);
  });

  it("repetir devolve o mesmo pedido, sem outro lead nem outro e-mail", async () => {
    const { user, planId } = await ready();
    const first = await send(user, planId);
    const again = await send(user, planId);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    // Mesmo se o parceiro sair ou o perfil mudar depois.
    await t.prisma.partner.updateMany({ data: { contactEmail: null } });
    expect((await send(user, planId)).body.id).toBe(first.body.id);
    expect(t.mailer.partnerLeads).toHaveLength(1);
    expect(await t.prisma.partnerLead.count()).toBe(1);

    // Pedir outros itens não some em silêncio: a pessoa precisa revogar e pedir de novo.
    const other = await send(user, planId, { debts: true });
    expect([other.status, other.body.code]).toEqual([409, "lead_already_open"]);
  });

  it("pedido com o envio em andamento não manda outro", async () => {
    const { user, planId } = await ready();
    const service = t.app.get(PartnerLeadsService, { strict: false });
    const input = {
      planId,
      accepted: true as const,
      consentVersion: PARTNER_CONSENT_VERSION,
      share: { income: false, debts: false },
    };
    let second: Awaited<ReturnType<PartnerLeadsService["create"]>> | undefined;
    const spy = vi.spyOn(t.mailer, "sendPartnerLead").mockImplementation(async () => {
      // O segundo clique chega enquanto o e-mail do primeiro ainda está saindo.
      second ??= await service.create(user.id, input);
    });
    const first = await service.create(user.id, input);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(second).toMatchObject({
      created: false,
      lead: { id: first.lead.id, status: "sending" },
    });
    expect(first).toMatchObject({ created: true, lead: { status: "sent" } });
  });

  it("o banco não deixa dois pedidos abertos nem 'enviado' sem a hora do envio", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    const row = await t.prisma.partnerLead.findUniqueOrThrow({
      where: { id: body.id },
    });
    await expect(
      t.prisma.partnerLead.create({ data: { ...row, id: randomUUID() } }),
    ).rejects.toThrow();
    await expect(
      t.prisma.partnerLead.update({ where: { id: body.id }, data: { sentAt: null } }),
    ).rejects.toThrow();
  });

  it("o evento de uso leva só o caminho e o que foi marcado", async () => {
    const { user, planId } = await ready();
    await t.prisma.usageEvent.deleteMany({ where: { name: "partner_lead_sent" } });
    await send(user, planId, { debts: true });
    const events = await t.prisma.usageEvent.findMany({ where: { name: "partner_lead_sent" } });
    expect(events.map((e) => e.properties)).toEqual([
      { path: "consortium", income: false, debts: true },
    ]);
  });
});

describe("falha do e-mail", () => {
  it("não diz 'enviado'; tentar de novo usa o mesmo pedido e a mesma chave", async () => {
    const { user, planId } = await ready();
    const spy = failNext();
    const failed = await send(user, planId);
    expect([failed.status, failed.body.code]).toEqual([502, "partner_delivery_failed"]);
    expect(failed.body.message).toBe(T.deliveryFailed);
    const [lead] = await list(user);
    expect(lead).toMatchObject({ status: "failed", sentAt: null });

    const retry = await send(user, planId);
    expect(retry.status).toBe(201);
    expect(retry.body).toMatchObject({ id: lead!.id, status: "sent" });
    expect(spy.mock.calls.map((call) => call[2])).toEqual([
      `partner-lead/${lead!.id}`,
      `partner-lead/${lead!.id}`,
    ]);
    expect(await t.prisma.partnerConsent.count()).toBe(1);
  });

  it("se a pessoa muda o que autoriza, a tentativa antiga fica encerrada e entra outro pedido", async () => {
    const { user, planId } = await ready();
    failNext();
    await send(user, planId, { debts: true });
    const retry = await send(user, planId);
    expect(retry.status).toBe(201);
    const items = await list(user);
    expect(items.map((i) => [i.status, i.items.includes("debts"), i.revokedAt !== null])).toEqual([
      ["sent", false, false],
      ["failed", true, true],
    ]);
  });

  it("envio que se perdeu no meio aparece como falha e pode ser repetido", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    await t.prisma.partnerLead.update({
      where: { id: body.id },
      data: { status: "sending", sentAt: null, attemptedAt: new Date(Date.now() - 3 * 60_000) },
    });
    expect((await list(user))[0]!.status).toBe("failed");
    expect((await send(user, planId)).body).toMatchObject({ id: body.id, status: "sent" });
  });
});

describe("revogar (RNF-SEG-33)", () => {
  it("encerra o pedido, guarda o registro e avisa que o e-mail já recebido não é apagado", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    const res = await user.post(`/v1/partner-leads/${body.id}/revoke`).send({});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: body.id, status: "sent", data: body.data });
    expect(res.body.revokedAt).not.toBeNull();
    expect(res.body.revokeNotice).toContain("já recebeu não é apagado");
    // Repetir não muda a data.
    const again = await user.post(`/v1/partner-leads/${body.id}/revoke`).send({});
    expect(again.body).toEqual(res.body);
    expect(await list(user)).toEqual([res.body]);

    // Depois de revogar, um pedido novo precisa de um aceite novo.
    expect((await user.get("/v1/partner-leads/preview")).body.openLead).toBeNull();
    const renewed = await send(user, planId, { debts: true });
    expect(renewed.status).toBe(201);
    expect(renewed.body.id).not.toBe(body.id);
    expect(await t.prisma.partnerConsent.count({ where: { userId: user.id } })).toBe(2);
  });

  it("aceite, envio e revogação ficam na auditoria, cada um uma vez e só com ids", async () => {
    const { user, planId } = await ready();
    const { id: partnerId } = await partner();
    const { body } = await send(user, planId, { debts: true });
    await send(user, planId, { debts: true });
    await user.post(`/v1/partner-leads/${body.id}/revoke`).send({});
    await user.post(`/v1/partner-leads/${body.id}/revoke`).send({});

    const events = await t.prisma.securityEvent.findMany({
      where: { userId: user.id, details: { path: ["leadId"], equals: body.id } },
      orderBy: { id: "asc" },
    });
    const items = ["name", "contact", "goal_value", "debts"];
    const ids = { leadId: body.id, partnerId };
    expect(events.map((e) => [e.kind, e.details])).toEqual([
      [
        "consent_given",
        { ...ids, kinds: ["partner"], items, textVersion: PARTNER_CONSENT_VERSION },
      ],
      ["partner_shared", { ...ids, items }],
      ["consent_revoked", { ...ids, kinds: ["partner"] }],
    ]);
  });

  it("revogar e pedir de novo tem limite por dia", async () => {
    const { user, planId } = await ready();
    for (let i = 0; i < 3; i++) {
      const { body, status } = await send(user, planId);
      expect(status).toBe(201);
      await user.post(`/v1/partner-leads/${body.id}/revoke`).send({});
    }
    const blocked = await send(user, planId);
    expect([blocked.status, blocked.body.message]).toEqual([429, T.tooMany]);
    expect(t.mailer.partnerLeads).toHaveLength(3);
  });

  it("apagar a meta não apaga o registro de quem recebeu os dados", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    expect((await user.del("/v1/goal")).status).toBeLessThan(300);
    expect(await list(user)).toEqual([body]);
  });
});

describe("estado do pedido pelo script da dupla (RF-PAR-03)", () => {
  const set = (id: string, status: Parameters<typeof setLeadStatus>[3]) =>
    setLeadStatus(t.prisma, usage, id, status);

  it("passa por em conversa e contratado, encerra o pedido e conta a métrica sem dizer de quem", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    await t.prisma.usageEvent.deleteMany({ where: { name: "partner_lead_status_changed" } });
    const open = await listOpenLeads(t.prisma);
    expect(open).toHaveLength(1);
    expect(open[0]).toContain(body.id);
    expect(open[0]).not.toContain(user.email);
    expect(open[0]).not.toContain("Ana");

    expect(await set(body.id, "in_conversation")).toEqual({ changed: true });
    expect(await set(body.id, "in_conversation")).toEqual({ changed: false });
    expect((await list(user))[0]!.status).toBe("in_conversation");
    await set(body.id, "contracted");
    expect((await list(user))[0]!.status).toBe("contracted");
    expect(await listOpenLeads(t.prisma)).toEqual([]);
    const events = await t.prisma.usageEvent.findMany({
      where: { name: "partner_lead_status_changed" },
      orderBy: { id: "asc" },
    });
    expect(events.map((e) => e.properties)).toEqual([
      { from: "sent", to: "in_conversation" },
      { from: "in_conversation", to: "contracted" },
    ]);
  });

  it("não muda pedido que não chegou, nem reabre quando já há outro aberto", async () => {
    const { user, planId } = await ready();
    failNext();
    await send(user, planId);
    const [failed] = await list(user);
    await expect(set(failed!.id, "contracted")).rejects.toThrow(LEAD_STATUS_TEXTS.notSent);
    await expect(set(planId, "contracted")).rejects.toThrow(LEAD_STATUS_TEXTS.notFound);

    const first = (await send(user, planId)).body.id as string;
    await set(first, "gave_up");
    expect((await send(user, planId)).status).toBe(201);
    await expect(set(first, "in_conversation")).rejects.toThrow(LEAD_STATUS_TEXTS.otherOpen);
  });

  it("pedido revogado continua encerrado", async () => {
    const { user, planId } = await ready();
    const { body } = await send(user, planId);
    await user.post(`/v1/partner-leads/${body.id}/revoke`).send({});
    await set(body.id, "in_conversation");
    expect(await listOpenLeads(t.prisma)).toEqual([]);
  });
});

describe("contato do parceiro na carga", () => {
  const load = (contactEmail: string | null | undefined, fictitious = true) =>
    loadPartners(
      t.prisma,
      {
        fictitious,
        partners: [
          {
            key: "contato",
            kind: "consortium",
            name: "Contato Teste",
            contactEmail,
            terms: [
              {
                assetKind: "car",
                validFrom: "2026-12-01",
                maxMonths: 80,
                commissionRate: 100,
                adminFeeRate: 1_500,
                reserveFundRate: 200,
              },
            ],
          },
        ],
      },
      { production: false, today: "2026-12-01" },
    );

  it("parceiro fictício só aceita e-mail de domínio reservado", async () => {
    await expect(load("vendas@empresa.com.br")).rejects.toThrow("domínio reservado");
    await expect(load("vendas@meuexample.com")).rejects.toThrow("domínio reservado");
    await load("vendas@empresa.test");
    expect((await partner("contato")).contactEmail).toBe("vendas@empresa.test");
  });

  it("sem o campo fica como está; nulo apaga", async () => {
    await load("vendas@empresa.test");
    await load(undefined);
    expect((await partner("contato")).contactEmail).toBe("vendas@empresa.test");
    await load(null);
    expect((await partner("contato")).contactEmail).toBeNull();
  });
});
