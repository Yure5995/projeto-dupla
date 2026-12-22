import type request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { grantAdmin } from "../src/admin/manage-admins";
import { totpCode, totpStep } from "../src/admin/totp";
import {
  type SampleConversationView,
  SAMPLE_SIZE,
} from "../src/ai/conversation-sample/conversation-sample.service";
import { maskConversationText } from "../src/ai/conversation-sample/mask-conversation";
import { aiMessageContext } from "../src/common/crypto/encrypted-fields";
import { FieldCipher } from "../src/common/crypto/field-cipher";
import { readEnv } from "../src/config/env";
import { SecurityAuditService } from "../src/security-audit/security-audit.service";
import { freshIp, startTestApp, type TestApp, type TestUser } from "./support/test-app";

// Amostra de conversas da IA no painel (M7-09, RF-ADM-05). Pessoas e dados fictícios.
// "Pessoa comum não entra" também está no ownership.test.ts, junto com as outras rotas do painel.

const URL = "/v1/admin/conversation-sample";

describe("máscara do texto", () => {
  const names = ["Ana Paula de Souza", "Bruno Lima"];
  it.each([
    ["Sou a Ana Paula, casada com o bruno", "Sou a [nome] [nome], casada com o [nome]"],
    ["Meu e-mail é ana.souza@exemplo.com", "Meu e-mail é [e-mail]"],
    ["Me liga no (11) 91234-5678", "Me liga no [telefone]"],
    ["CPF 529.982.247-25", "CPF [documento]"],
    ["agência 1234 conta 12345-6", "agência [número de conta] conta [número de conta]"],
    ["Você tem R$ 2.450,00 nas contas.", "Você tem [valor] nas contas."],
    ["gastei 40 no mercado", "gastei [valor] no mercado"],
    ["ganho 5 mil reais e poupo 10%", "ganho [valor] e poupo [valor]"],
    ["gastei quarenta e cinco reais", "gastei [valor]"],
    ["devo dois mil e quinhentos", "devo [valor]"],
    ["quero abrir uma conta", "quero abrir uma conta"],
    ["emprestei para o Carlos ontem", "emprestei para o [nome] ontem"],
    ["Carlos Mendes me deve", "[nome] [nome] me deve"],
    ["meu insta é @ana_souza99", "meu insta é [nome]"],
    ["veja https://exemplo.com/ana?x=1", "veja [link]"],
    ["pix 0190f0f0-0000-7000-8000-000000000000", "pix [código]"],
    ["O Rumo não recomenda CDB. Procure a CVM.", "O Rumo não recomenda CDB. Procure a CVM."],
    ["Oi! Posso gastar mais?\nQuero viajar.", "Oi! Posso gastar mais?\nQuero viajar."],
  ])("%s", (text, masked) => {
    expect(maskConversationText(text, names)).toBe(masked);
  });

  it("não deixa nenhum número passar", () => {
    const text = "Dia 10/12/2026, 3x de 99,90, final 4321, apto 52B, r$1.000 e １２ reais";
    expect(maskConversationText(text, [])).not.toMatch(/\p{Nd}/u);
  });
});

describe("rota do painel", () => {
  let t: TestApp;
  let admin: { user: TestUser; draw: () => request.Test };
  const cipher = FieldCipher.fromEnv(readEnv());

  beforeAll(async () => {
    t = await startTestApp();
  });
  beforeEach(async () => {
    await t.prisma.aiConversation.deleteMany();
    admin = await newAdmin();
  });
  afterAll(() => t.close());

  const cookieOf = (res: request.Response) =>
    ((res.headers["set-cookie"] as unknown as string[] | undefined) ?? [])
      .find((c) => c.startsWith("rumo_admin="))!
      .split(";")[0]!;

  const adminPost = (url: string, cookie = "") =>
    t
      .http()
      .post(url)
      .set("X-Requested-With", "rumo")
      .set("X-Forwarded-For", freshIp())
      .set("Cookie", cookie);

  async function newAdmin() {
    const user = await t.signIn("admin");
    const setupCode = await grantAdmin(t.prisma, cipher, user.email);
    await t.prisma.loginCode.updateMany({ data: { createdAt: new Date(Date.now() - 120_000) } });
    await adminPost("/v1/auth/code").send({ email: user.email });
    const login = await adminPost("/v1/admin/login").send({
      email: user.email,
      code: t.mailer.lastCodeFor(user.email),
    });
    const pending = cookieOf(login);
    // Antes do segundo fator a amostra não abre.
    expect((await t.http().get(URL).set("Cookie", pending)).status).toBe(403);
    const setup = await adminPost("/v1/admin/second-factor/setup", pending).send({ setupCode });
    const code = totpCode(setup.body.secret as string, totpStep());
    const confirm = await adminPost("/v1/admin/second-factor/confirm", pending).send({ code });
    expect(confirm.status).toBe(204);
    const cookie = cookieOf(confirm);
    return {
      user,
      draw: () => t.http().get(URL).set("Cookie", cookie).set("X-Forwarded-For", freshIp()),
    };
  }

  const conversationOf = (user: TestUser, question: string, answer: string) =>
    t.prisma.aiConversation.create({
      data: {
        userId: user.id,
        messageCount: 2,
        messages: {
          create: [
            { role: "user" as const, text: question, sources: [] },
            { role: "assistant" as const, text: answer, sources: ["saldos"] },
          ].map(({ text, ...message }, index) => ({
            ...message,
            userId: user.id,
            position: index + 1,
            contentCiphertext: cipher.encrypt(text, aiMessageContext(user.id)),
          })),
        },
      },
    });

  const eventsBy = (actorUserId: string) =>
    t.prisma.securityEvent.findMany({ where: { actorUserId, kind: "admin_access" } });

  it("mostra a conversa mascarada, sem id, pessoa nem data, e grava quem viu", async () => {
    const ana = await t.signIn("ana");
    await t.prisma.user.update({ where: { id: ana.id }, data: { name: "Ana Paula Souza" } });
    const { id } = await conversationOf(
      ana,
      "sou ana, tenho 40 reais?",
      "Ana, você tem R$ 2.450,00.",
    );

    const res = await admin.draw();
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({
      items: [
        {
          messages: [
            { role: "user", text: "sou [nome], tenho [valor]?", sources: [] },
            { role: "assistant", text: "[nome], você tem [valor].", sources: ["saldos"] },
          ],
        },
      ],
    });
    expect(await eventsBy(admin.user.id)).toEqual([
      expect.objectContaining({
        userId: ana.id,
        details: { view: "conversationSample", conversationId: id },
      }),
    ]);
  });

  it("esconde também o nome de quem divide o espaço", async () => {
    const [ana, bia] = [await t.signIn("ana"), await t.signIn("bia")];
    await t.prisma.user.update({ where: { id: bia.id }, data: { name: "Beatriz Rocha" } });
    // O espaço nasce no primeiro uso.
    await ana.post("/v1/accounts").send({ kind: "checking", name: "Banco", openingBalance: 0 });
    const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: ana.id } });
    await t.prisma.spaceMember.create({ data: { spaceId, userId: bia.id, role: "member" } });
    await conversationOf(ana, "a beatriz pagou a conta?", "Sim.");
    const [item] = (await admin.draw()).body.items as SampleConversationView[];
    expect(item!.messages[0]!.text).toBe("a [nome] pagou a conta?");
  });

  it("sorteia no máximo o tamanho da amostra, sem conversa vazia, e grava uma linha por conversa", async () => {
    const ana = await t.signIn("ana");
    await t.prisma.aiConversation.create({ data: { userId: ana.id } });
    expect((await admin.draw()).body).toEqual({ items: [] });
    expect(await eventsBy(admin.user.id)).toEqual([]);

    for (let i = 0; i < SAMPLE_SIZE + 2; i++) await conversationOf(ana, "oi", "Olá!");
    const { items } = (await admin.draw()).body as { items: SampleConversationView[] };
    expect(items).toHaveLength(SAMPLE_SIZE);
    expect(items.every(({ messages }) => messages.length === 2)).toBe(true);
    expect(await eventsBy(admin.user.id)).toHaveLength(SAMPLE_SIZE);
  });

  it("se a auditoria falhar, nada é lido nem mostrado", async () => {
    await conversationOf(await t.signIn("ana"), "segredo da ana", "Certo.");
    const record = vi
      .spyOn(t.app.get(SecurityAuditService), "record")
      .mockRejectedValue(new Error("auditoria fora do ar"));
    const read = vi.spyOn(FieldCipher.prototype, "decrypt");
    try {
      const res = await admin.draw();
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain("segredo");
      expect(read.mock.calls.filter(([, context]) => context?.startsWith("ai_messages"))).toEqual(
        [],
      );
    } finally {
      record.mockRestore();
      read.mockRestore();
    }
  });
});
