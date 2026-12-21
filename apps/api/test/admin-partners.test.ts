import { readFileSync } from "node:fs";
import path from "node:path";

import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { grantAdmin } from "../src/admin/manage-admins";
import { totpCode, totpStep } from "../src/admin/totp";
import { UsageEventsService } from "../src/analytics/usage-events.service";
import { todayInSaoPaulo, addDaysCivil } from "../src/common/civil-date";
import { partnerLeadContext } from "../src/common/crypto/encrypted-fields";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { AdminPartnersService } from "../src/partners/admin-partners.service";
import type { AdminLeadView, AdminPartnerView } from "../src/partners/admin-partners.service";
import { ADMIN_PARTNERS_TEXTS as T } from "../src/partners/admin-partners.texts";
import { loadPartners } from "../src/partners/load-partners";
import { SecurityAuditService } from "../src/security-audit/security-audit.service";
import { freshIp, startTestApp, type TestApp, type TestUser } from "./support/test-app";

// Encaminhamentos e parceiros no painel (M7-07, RF-ADM-03 e 04). Parceiros e contas fictícios.
// "Pessoa comum não entra" também está no ownership.test.ts, junto com as outras rotas do painel.

let t: TestApp;
const cipher = FieldCipher.fromEnv(readEnv());
const partnersFile: unknown = JSON.parse(
  readFileSync(path.resolve(__dirname, "../prisma/data/partners.test.json"), "utf8"),
);
const today = todayInSaoPaulo();

const clean = async () => {
  await t.prisma.partnerLead.deleteMany();
  await t.prisma.partnerConsent.deleteMany();
  await t.prisma.partner.deleteMany();
};

beforeAll(async () => {
  t = await startTestApp();
});
beforeEach(async () => {
  await clean();
  await loadPartners(t.prisma, partnersFile, { production: false, today: "2026-12-01" });
});
afterAll(async () => {
  await clean();
  await t.close();
});

const cookieOf = (res: request.Response) =>
  ((res.headers["set-cookie"] as unknown as string[] | undefined) ?? [])
    .find((c) => c.startsWith("rumo_admin="))!
    .split(";")[0]!;

const adminPost = (url: string, cookie: string) =>
  t
    .http()
    .post(url)
    .set("X-Requested-With", "rumo")
    .set("X-Forwarded-For", freshIp())
    .set("Cookie", cookie);

/** Entra no painel pelo e-mail. Devolve a sessão ainda sem o segundo fator. */
async function emailLogin(user: TestUser) {
  await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
  expect((await adminPost("/v1/auth/code", "").send({ email: user.email })).status).toBe(202);
  const res = await adminPost("/v1/admin/login", "").send({
    email: user.email,
    code: t.mailer.lastCodeFor(user.email),
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return cookieOf(res);
}

interface AdminClient {
  user: TestUser;
  get(url: string): request.Test;
  post(url: string): request.Test;
  patch(url: string): request.Test;
  put(url: string): request.Test;
}

const client = (user: TestUser, cookie: string): AdminClient => {
  const write = (verb: "post" | "patch" | "put") => (url: string) =>
    t
      .http()
      [verb](url)
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .set("Cookie", cookie);
  return {
    user,
    get: (url) => t.http().get(url).set("Cookie", cookie),
    post: write("post"),
    patch: write("patch"),
    put: write("put"),
  };
};

/** Admin com o app autenticador confirmado. */
async function newAdmin(): Promise<AdminClient> {
  const user = await t.signIn("admin");
  const setupCode = await grantAdmin(t.prisma, cipher, user.email);
  const pending = await emailLogin(user);
  const setup = await adminPost("/v1/admin/second-factor/setup", pending).send({ setupCode });
  expect(setup.status).toBe(200);
  const code = totpCode(setup.body.secret as string, totpStep());
  const confirm = await adminPost("/v1/admin/second-factor/confirm", pending).send({ code });
  expect(confirm.status).toBe(204);
  return client(user, cookieOf(confirm));
}

// Um admin novo por teste: o log de auditoria é só de acréscimo, então cada teste olha só os eventos do seu admin.
let admin: AdminClient;
beforeEach(async () => {
  admin = await newAdmin();
});

const partnerByKey = (key = "teste-consorcio") =>
  t.prisma.partner.findUniqueOrThrow({ where: { key } });

/** Pedido de uma pessoa a um parceiro, direto no banco. `sent` por padrão. */
async function leadFor(user: TestUser, status: "sent" | "failed" = "sent", key?: string) {
  const partner = await partnerByKey(key);
  const toPartner = {
    user: { connect: { id: user.id } },
    partner: { connect: { id: partner.id } },
  };
  return t.prisma.partnerLead.create({
    data: {
      ...toPartner,
      consent: {
        create: {
          ...toPartner,
          items: ["name" as const, "contact" as const, "goal_value" as const],
          textVersion: "teste",
        },
      },
      planId: partner.id,
      path: partner.kind === "consortium" ? "consortium" : "financing_price",
      status,
      sentAt: status === "sent" ? new Date() : null,
      payloadCiphertext: cipher.encrypt("{}", partnerLeadContext(user.id)),
    },
  });
}

const eventsBy = (actorUserId: string, kind: string) =>
  t.prisma.securityEvent.findMany({
    where: { actorUserId, kind: kind as never },
    orderBy: { occurredAt: "asc" },
  });

const consortiumTerms = (validFrom: string, adminFeeRate = 1500) => ({
  assetKind: "car",
  validFrom,
  maxMonths: 80,
  commissionRate: 100,
  adminFeeRate,
  reserveFundRate: 200,
});

describe("quem pode entrar", () => {
  const routes: [string, string, object?][] = [
    ["get", "/v1/admin/partner-leads"],
    ["patch", "/v1/admin/partner-leads/0190f0f0-0000-7000-8000-000000000000", { status: "sent" }],
    ["get", "/v1/admin/partners"],
    ["post", "/v1/admin/partners", {}],
    ["patch", "/v1/admin/partners/0190f0f0-0000-7000-8000-000000000000", { name: "X" }],
    ["put", "/v1/admin/partners/0190f0f0-0000-7000-8000-000000000000/terms", {}],
  ];

  it("pessoa comum, com a sessão do app, recebe 401 e nada muda", async () => {
    const ana = await t.signIn("ana");
    const lead = await leadFor(ana);
    for (const [verb, url, body] of routes) {
      const res = await (ana[verb as "get" | "post" | "patch" | "put"](url) as request.Test).send(
        body,
      );
      expect({ url, status: res.status, code: res.body.code }).toEqual({
        url,
        status: 401,
        code: "unauthenticated",
      });
    }
    const own = await ana
      .patch(`/v1/admin/partner-leads/${lead.id}`)
      .send({ status: "contracted" });
    expect(own.status).toBe(401);
    expect((await t.prisma.partnerLead.findUniqueOrThrow({ where: { id: lead.id } })).status).toBe(
      "sent",
    );
  });

  it("admin sem o segundo fator recebe 403", async () => {
    const user = await t.signIn("meio");
    const setupCode = await grantAdmin(t.prisma, cipher, user.email);
    expect(setupCode).toBeTruthy();
    const pending = client(user, await emailLogin(user));
    const res = await pending.get("/v1/admin/partners");
    expect({ status: res.status, code: res.body.code }).toEqual({
      status: 403,
      code: "second_factor_required",
    });
  });
});

describe("encaminhamentos (RF-ADM-03)", () => {
  it("lista do mais novo ao mais antigo, filtra e não mostra quem é a pessoa", async () => {
    const ana = await t.signIn("ana");
    const bia = await t.signIn("bia");
    const first = await leadFor(ana);
    const failed = await leadFor(bia, "failed");
    const other = await leadFor(bia, "sent", "teste-financiamento");

    const all = await admin.get("/v1/admin/partner-leads");
    expect(all.status).toBe(200);
    expect(all.headers["cache-control"]).toBe("no-store");
    const items = all.body.items as AdminLeadView[];
    expect(items.map((i) => i.id)).toEqual([other.id, failed.id, first.id]);
    const text = JSON.stringify(all.body);
    for (const secret of [ana.email, bia.email, ana.id, bia.id]) expect(text).not.toContain(secret);
    expect(items[0]).toMatchObject({
      partner: { name: "Financiamento Teste (fictício)" },
      path: "financing_price",
      status: "sent",
      revoked: false,
      closedAt: null,
    });

    const onlyFailed = await admin.get("/v1/admin/partner-leads?status=failed");
    expect((onlyFailed.body.items as AdminLeadView[]).map((i) => i.id)).toEqual([failed.id]);
    const partner = await partnerByKey();
    const byPartner = await admin.get(`/v1/admin/partner-leads?partnerId=${partner.id}`);
    expect((byPartner.body.items as AdminLeadView[]).map((i) => i.id)).toEqual([
      failed.id,
      first.id,
    ]);
    expect((await admin.get("/v1/admin/partner-leads?status=outro")).status).toBe(400);
  });

  it("pagina pelo cursor", async () => {
    const ana = await t.signIn("ana");
    const ids = [];
    for (const key of ["teste-consorcio", "teste-financiamento"])
      ids.push((await leadFor(ana, "sent", key)).id);
    const page1 = await admin.get("/v1/admin/partner-leads?limit=1");
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.nextCursor).toBe(ids[1]);
    const page2 = await admin.get(
      `/v1/admin/partner-leads?limit=1&cursor=${page1.body.nextCursor}`,
    );
    expect((page2.body.items as AdminLeadView[]).map((i) => i.id)).toEqual([ids[0]]);
    expect(page2.body.nextCursor).toBeNull();
  });

  it("ver a lista grava quem viu o pedido de quem (admin_access)", async () => {
    const ana = await t.signIn("ana");
    const bia = await t.signIn("bia");
    await leadFor(ana);
    await leadFor(ana, "sent", "teste-financiamento");
    await leadFor(bia);
    const before = (await eventsBy(admin.user.id, "admin_access")).length;
    await admin.get("/v1/admin/partner-leads");
    const seen = (await eventsBy(admin.user.id, "admin_access")).slice(before);
    expect(seen.map((e) => e.userId).sort()).toEqual([ana.id, bia.id].sort());
    expect(seen[0]!.details).toEqual({ view: "partnerLeads" });
  });

  it("muda o estado, encerra ao contratar e grava na auditoria e no evento de uso", async () => {
    const ana = await t.signIn("ana");
    const lead = await leadFor(ana);
    const usageBefore = await t.prisma.usageEvent.count({
      where: { name: "partner_lead_status_changed" },
    });

    const talking = await admin
      .patch(`/v1/admin/partner-leads/${lead.id}`)
      .send({ status: "in_conversation" });
    expect(talking.status, JSON.stringify(talking.body)).toBe(200);
    expect(talking.body).toMatchObject({ id: lead.id, status: "in_conversation", closedAt: null });

    const done = await admin
      .patch(`/v1/admin/partner-leads/${lead.id}`)
      .send({ status: "contracted" });
    expect(done.body.status).toBe("contracted");
    expect(done.body.closedAt).not.toBeNull();

    // Igual ao que já está: nada muda e nada é gravado.
    const again = await admin
      .patch(`/v1/admin/partner-leads/${lead.id}`)
      .send({ status: "contracted" });
    expect(again.status).toBe(200);

    const events = await t.prisma.securityEvent.findMany({
      where: { kind: "admin_lead_status_changed", userId: ana.id },
      orderBy: { occurredAt: "asc" },
    });
    expect(events.map((e) => [e.actorUserId, e.details])).toEqual([
      [admin.user.id, { leadId: lead.id, from: "sent", to: "in_conversation" }],
      [admin.user.id, { leadId: lead.id, from: "in_conversation", to: "contracted" }],
    ]);
    expect(
      await t.prisma.usageEvent.count({ where: { name: "partner_lead_status_changed" } }),
    ).toBe(usageBefore + 2);
  });

  it("recusa estado do envio, pedido que não chegou ao parceiro e pedido que não existe", async () => {
    const ana = await t.signIn("ana");
    const failed = await leadFor(ana, "failed");
    const sendingStatus = await admin
      .patch(`/v1/admin/partner-leads/${failed.id}`)
      .send({ status: "failed" });
    expect(sendingStatus.status).toBe(400);
    const notSent = await admin
      .patch(`/v1/admin/partner-leads/${failed.id}`)
      .send({ status: "contracted" });
    expect({
      status: notSent.status,
      code: notSent.body.code,
      message: notSent.body.message,
    }).toEqual({
      status: 409,
      code: "lead_not_sent",
      message: T.leadNotSent,
    });
    const missing = await admin
      .patch("/v1/admin/partner-leads/0190f0f0-0000-7000-8000-000000000000")
      .send({ status: "contracted" });
    expect({ status: missing.status, code: missing.body.code }).toEqual({
      status: 404,
      code: "not_found",
    });
    expect(await eventsBy(admin.user.id, "admin_lead_status_changed")).toHaveLength(0);
  });

  it("não reabre um pedido se a pessoa já tem outro aberto com o parceiro", async () => {
    const ana = await t.signIn("ana");
    const old = await leadFor(ana);
    await admin.patch(`/v1/admin/partner-leads/${old.id}`).send({ status: "gave_up" });
    await leadFor(ana);
    const reopen = await admin
      .patch(`/v1/admin/partner-leads/${old.id}`)
      .send({ status: "in_conversation" });
    expect({ status: reopen.status, code: reopen.body.code }).toEqual({
      status: 409,
      code: "lead_other_open",
    });
  });
});

describe("parceiros (RF-ADM-04)", () => {
  const newPartner = (extra: object = {}) => ({
    key: "novo-consorcio",
    kind: "consortium",
    name: "Novo Consórcio (fictício)",
    fictitious: true,
    contactEmail: "novo@parceiro.test",
    terms: [consortiumTerms(today)],
    ...extra,
  });

  it("lista com o e-mail de contato mascarado e marca a taxa que vale hoje", async () => {
    const partner = await partnerByKey();
    await admin
      .put(`/v1/admin/partners/${partner.id}/terms`)
      .send(consortiumTerms(addDaysCivil(today, 30), 1400));
    const res = await admin.get("/v1/admin/partners");
    expect(res.status).toBe(200);
    const found = (res.body.items as AdminPartnerView[]).find((p) => p.key === "teste-consorcio")!;
    expect(found.contactEmail).toBe("c***@parceiro.test");
    const car = found.terms.filter((r) => r.assetKind === "car");
    expect(car.map((r) => [r.validFrom, r.current, r.adminFeeRate])).toEqual([
      [addDaysCivil(today, 30), false, 1400],
      ["2026-12-01", true, 1500],
    ]);
  });

  it("cadastra parceiro com taxas e grava na auditoria", async () => {
    const res = await admin.post("/v1/admin/partners").send(newPartner());
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body).toMatchObject({
      key: "novo-consorcio",
      kind: "consortium",
      fictitious: true,
      active: true,
      terms: [{ assetKind: "car", validFrom: today, current: true, adminFeeRate: 1500 }],
    });
    const [event] = await eventsBy(admin.user.id, "admin_partner_changed");
    expect(event!.details).toEqual({ partnerId: res.body.id, action: "created", termsCount: 1 });
    expect(event!.userId).toBeNull();
  });

  it("recusa chave repetida, taxa do outro tipo, taxas repetidas e e-mail real em parceiro fictício", async () => {
    const taken = await admin
      .post("/v1/admin/partners")
      .send(newPartner({ key: "teste-consorcio" }));
    expect({ status: taken.status, code: taken.body.code }).toEqual({
      status: 409,
      code: "partner_key_taken",
    });
    const wrongKind = await admin
      .post("/v1/admin/partners")
      .send(newPartner({ kind: "financing" }));
    expect(wrongKind.status).toBe(400);
    const repeated = await admin
      .post("/v1/admin/partners")
      .send(newPartner({ terms: [consortiumTerms(today), consortiumTerms(today, 1000)] }));
    expect(repeated.body.code).toBe("repeated_terms");
    const real = await admin
      .post("/v1/admin/partners")
      .send(newPartner({ contactEmail: "contato@empresa.com.br" }));
    expect({ status: real.status, code: real.body.code }).toEqual({
      status: 422,
      code: "real_email_in_fictitious",
    });
    expect(await eventsBy(admin.user.id, "admin_partner_changed")).toHaveLength(0);
  });

  it("em produção, parceiro fictício não entra", async () => {
    const service = new AdminPartnersService(
      t.prisma,
      new SecurityAuditService(t.prisma),
      new UsageEventsService(t.prisma),
      { production: true },
    );
    await expect(
      service.createPartner(
        admin.user.id,
        newPartner() as Parameters<typeof service.createPartner>[1],
      ),
    ).rejects.toMatchObject({ code: "fictitious_in_production" });
  });

  it("muda nome, contato e se aparece no comparador; só grava o que mudou", async () => {
    const partner = await partnerByKey();
    const res = await admin
      .patch(`/v1/admin/partners/${partner.id}`)
      .send({ name: "Consórcio Renomeado (fictício)", active: false });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body).toMatchObject({ name: "Consórcio Renomeado (fictício)", active: false });
    expect((await partnerByKey()).archivedAt).not.toBeNull();

    const same = await admin.patch(`/v1/admin/partners/${partner.id}`).send({ active: false });
    expect(same.status).toBe(200);
    const back = await admin.patch(`/v1/admin/partners/${partner.id}`).send({ active: true });
    expect(back.body.active).toBe(true);

    const events = await eventsBy(admin.user.id, "admin_partner_changed");
    expect(events.map((e) => e.details)).toEqual([
      { partnerId: partner.id, action: "updated", fields: ["name", "active"] },
      { partnerId: partner.id, action: "updated", fields: ["active"] },
    ]);

    expect((await admin.patch(`/v1/admin/partners/${partner.id}`).send({})).status).toBe(400);
    const real = await admin
      .patch(`/v1/admin/partners/${partner.id}`)
      .send({ contactEmail: "a@empresa.com.br" });
    expect(real.body.code).toBe("real_email_in_fictitious");
    const missing = await admin
      .patch("/v1/admin/partners/0190f0f0-0000-7000-8000-000000000000")
      .send({ name: "X" });
    expect(missing.status).toBe(404);
  });

  it("taxa com vigência: nova data entra, futura pode ser corrigida, a que já vale não muda", async () => {
    const partner = await partnerByKey();
    const url = `/v1/admin/partners/${partner.id}/terms`;
    const next = addDaysCivil(today, 10);

    const created = await admin.put(url).send(consortiumTerms(next, 1300));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const fixed = await admin.put(url).send(consortiumTerms(next, 1250));
    expect(fixed.status).toBe(200);
    const unchanged = await admin.put(url).send(consortiumTerms(next, 1250));
    expect(unchanged.status).toBe(200);
    const car = (fixed.body as AdminPartnerView).terms.filter((r) => r.assetKind === "car");
    expect(car.map((r) => [r.validFrom, r.adminFeeRate])).toEqual([
      [next, 1250],
      ["2026-12-01", 1500],
    ]);

    const current = await admin.put(url).send(consortiumTerms("2026-12-01", 900));
    expect({ status: current.status, code: current.body.code }).toEqual({
      status: 409,
      code: "terms_already_valid",
    });
    const past = await admin.put(url).send(consortiumTerms(addDaysCivil(today, -1), 900));
    expect(past.body.code).toBe("terms_already_valid");

    const financing = await admin.put(url).send({
      assetKind: "car",
      validFrom: next,
      maxMonths: 60,
      commissionRate: 100,
      monthlyRate: 200,
      upfrontFees: 0,
      monthlyFees: 0,
      iofRate: 300,
    });
    expect(financing.body.code).toBe("terms_kind_mismatch");
    expect((await admin.put(url).send({ assetKind: "car" })).status).toBe(400);

    const events = await eventsBy(admin.user.id, "admin_partner_changed");
    expect(events.map((e) => e.details)).toEqual([
      { partnerId: partner.id, action: "termsCreated", assetKind: "car", validFrom: next },
      { partnerId: partner.id, action: "termsUpdated", assetKind: "car", validFrom: next },
    ]);
  });
});
