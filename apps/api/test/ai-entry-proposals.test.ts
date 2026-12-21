import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AiProvider, FakeAiProvider } from "../src/ai/ai-provider";
import type { AiReply, AiToolCall } from "../src/ai/ai.types";
import { CONVERSATION_TEXTS } from "../src/ai/conversations/conversations.texts";
import { PROPOSE_ENTRY } from "../src/ai/entry-proposals/propose-entry.tool";
import { AiToolbox } from "../src/ai/tools/ai-toolbox";
import { UsageEventsService } from "../src/analytics/usage-events.service";
import { addDaysCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp, type TestApp, type TestUser } from "./support/test-app";

// Gasto por mensagem (M5-07, RF-IA-02, RNF-SEG-28): a IA só propõe, a pessoa confirma e só aí o lançamento
// existe. Sempre com o provedor falso.

const CONFIRM = "/v1/assistant/entry-proposals/confirm";

let t: TestApp;
let fake: FakeAiProvider;
let toolbox: AiToolbox;

beforeAll(async () => {
  t = await startTestApp();
  fake = t.app.get(AiProvider) as FakeAiProvider;
  toolbox = t.app.get(AiToolbox);
});
afterAll(() => t.close());
beforeEach(async () => {
  fake.reset();
  await t.prisma.aiSpendDay.deleteMany();
});

let callId = 0;
const call = (args: unknown): AiToolCall => ({
  id: `call_${++callId}`,
  name: PROPOSE_ENTRY,
  arguments: args,
});
const usage = { inputTokens: 10, outputTokens: 5, costMicros: 1_000n };
const says = (text: string): AiReply => ({ text, toolCalls: [], usage });
const asks = (...calls: AiToolCall[]): AiReply => ({ text: "", toolCalls: calls, usage });

async function propose(user: TestUser, args: unknown): Promise<Record<string, unknown>> {
  const [message] = await toolbox.run(user.id, [call(args)]);
  if (message?.role !== "tool") throw new Error("esperava o resultado da ferramenta");
  return message.result as Record<string, unknown>;
}

async function addAccount(user: TestUser, kind: string, name: string): Promise<string> {
  const res = await user.post("/v1/accounts").send({ kind, name, openingBalance: 100_000 });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

interface Category {
  id: string;
  name: string;
  version: number;
  children: Category[];
}
async function category(user: TestUser, name: string): Promise<Category> {
  const roots = (await user.get("/v1/categories")).body.items as Category[];
  const found = roots.flatMap((root) => [root, ...root.children]).find((c) => c.name === name);
  if (!found) throw new Error(`sem a categoria ${name}`);
  return found;
}

const entriesOf = async (user: TestUser) =>
  ((await user.get("/v1/entries")).body.items as { kind: string }[]).filter(
    (entry) => entry.kind === "expense",
  );

async function send(user: TestUser, text: string) {
  const { body } = await user.post("/v1/assistant/conversations");
  return user.post(`/v1/assistant/conversations/${body.id}/messages`).send({ text });
}

describe("ferramenta propor_lancamento", () => {
  it("entra na lista com argumentos fechados e sem pedir id nenhum", () => {
    const tool = toolbox.definitions().find((item) => item.name === PROPOSE_ENTRY);
    expect(tool?.parameters).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["reais"],
    });
    expect(JSON.stringify(tool?.parameters)).not.toMatch(/uuid|Id"/);
    expect(tool?.description).toMatch(/Não salva nada/);
  });

  it("monta a proposta com a conta, a categoria e a data, sem gravar", async () => {
    const user = await t.signIn("ana");
    const accountId = await addAccount(user, "checking", "Nubank da Ana");
    await addAccount(user, "cash", "Carteira");
    const groceries = await category(user, "Mercado");

    const result = await propose(user, {
      reais: 40,
      centavos: 50,
      daysAgo: 1,
      account: "nubank",
      category: "MERCADO",
    });
    expect(result).toMatchObject({
      saved: false,
      amount: { cents: 4_050, brl: "R$\u00a040,50" },
      date: addDaysCivil(todayInSaoPaulo(), -1),
      account: { id: accountId, kind: "checking", kindLabel: "conta corrente" },
      category: { id: groceries.id, name: "Mercado" },
    });
    // O nome que ela deu à conta não vai para a IA (D-18).
    expect(JSON.stringify(result)).not.toContain("Nubank");
    expect(await entriesOf(user)).toHaveLength(0);
  });

  it("sem dizer a conta: usa a única que existe; com duas, a pessoa escolhe", async () => {
    const user = await t.signIn("ana");
    const first = await addAccount(user, "checking", "Principal");
    expect(await propose(user, { reais: 10 })).toMatchObject({
      account: { id: first },
      category: null,
      date: todayInSaoPaulo(),
    });
    const cash = await addAccount(user, "cash", "Carteira");
    expect(await propose(user, { reais: 10 })).toMatchObject({ account: null });
    // Pelo tipo também acha, quando só uma conta é daquele tipo.
    expect(await propose(user, { reais: 10, account: "dinheiro" })).toMatchObject({
      account: { id: cash },
    });
    expect(await propose(user, { reais: 10, account: "banco que não existe" })).toMatchObject({
      account: null,
    });
  });

  it("categoria que não existe, oculta ou de entrada volta como erro com a lista das que valem", async () => {
    const user = await t.signIn("ana");
    const groceries = await category(user, "Mercado");
    const hidden = await user
      .patch(`/v1/categories/${groceries.id}`)
      .send({ version: groceries.version, hidden: true });
    expect(hidden.status).toBe(200);
    for (const name of ["foguete", "mercado", "Salário"]) {
      const result = await propose(user, { reais: 10, category: name });
      expect(result).toMatchObject({ error: "unknown_category" });
      expect(result.categories).toContain("Restaurantes");
      expect(result.categories).not.toContain("Mercado");
      expect(result.categories).not.toContain("Salário");
    }
  });

  it("valor zero, negativo ou quebrado, data depois de hoje, campo a mais: erro, sem proposta", async () => {
    const user = await t.signIn("ana");
    const tomorrow = addDaysCivil(todayInSaoPaulo(), 1);
    for (const args of [
      {},
      { reais: 0 },
      { reais: -5 },
      { reais: 40.5 },
      { reais: 40, centavos: 100 },
      { reais: 40, date: tomorrow },
      { reais: 40, date: "2026-12-01", daysAgo: 1 },
      { reais: 40, accountId: randomUUID() },
      { reais: 40, confirmed: true },
    ]) {
      expect(await propose(user, args), JSON.stringify(args)).toMatchObject({
        error: "invalid_arguments",
      });
    }
  });

  it("a Bia não acha a conta nem a categoria da Ana", async () => {
    const ana = await t.signIn("ana");
    await addAccount(ana, "checking", "Banco Azul");
    const created = await ana.post("/v1/categories").send({ name: "Aquarismo", kind: "expense" });
    expect(created.status).toBe(201);
    const bia = await t.signIn("bia");
    expect(await propose(bia, { reais: 10, account: "Banco Azul" })).toMatchObject({
      account: null,
    });
    const result = await propose(bia, { reais: 10, category: "Aquarismo" });
    expect(result).toMatchObject({ error: "unknown_category" });
    expect(result.categories).not.toContain("Aquarismo");
  });
});

describe("na conversa", () => {
  it("a resposta traz a proposta para o cartão, e nada é gravado", async () => {
    const user = await t.signIn("ana");
    const accountId = await addAccount(user, "checking", "Principal");
    const groceries = await category(user, "Mercado");
    fake.reply(
      asks(call({ reais: 40, category: "mercado" }), call({ reais: 20 })),
      says("Confira os dois gastos e confirme."),
    );
    const sent = await send(user, "gastei 40 no mercado e mais 20");
    expect(sent.status).toBe(201);
    const date = todayInSaoPaulo();
    expect(sent.body.proposals).toEqual([
      { amount: 4_000, date, accountId, categoryId: groceries.id },
      { amount: 2_000, date, accountId, categoryId: null },
    ]);
    expect(sent.body.assistantMessage.sources).toEqual([PROPOSE_ENTRY]);
    expect(await entriesOf(user)).toHaveLength(0);
  });

  it("categoria errada e depois certa vira uma proposta só", async () => {
    const user = await t.signIn("ana");
    await addAccount(user, "checking", "Principal");
    fake.reply(
      asks(call({ reais: 40, category: "comilança" })),
      asks(call({ reais: 40, category: "mercado" })),
      says("Confira e confirme."),
    );
    const sent = await send(user, "gastei 40 em comilança");
    expect(sent.body.proposals).toHaveLength(1);
  });

  it("IA que propõe e não escreve nada: a pessoa lê para conferir o gasto", async () => {
    const user = await t.signIn("ana");
    fake.reply(asks(call({ reais: 40 })), says(""));
    const sent = await send(user, "gastei 40");
    expect(sent.body.assistantMessage.text).toBe(CONVERSATION_TEXTS.proposalReady);
    expect(sent.body.proposals).toHaveLength(1);
  });

  it("pergunta comum não traz proposta", async () => {
    const user = await t.signIn("ana");
    fake.reply(says("Oi! Sou uma inteligência artificial."));
    expect((await send(user, "oi")).body.proposals).toEqual([]);
  });
});

describe("confirmar", () => {
  it("cria o gasto pago com o que a pessoa conferiu, e repetir não duplica", async () => {
    const user = await t.signIn("ana");
    const accountId = await addAccount(user, "checking", "Principal");
    const groceries = await category(user, "Mercado");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");
    const key = randomUUID();
    const body = { amount: 4_500, date: "2026-12-10", accountId, categoryId: groceries.id };

    const first = await user.post(CONFIRM).set("Idempotency-Key", key).send(body);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ ...body, kind: "expense", paid: true });
    const again = await user.post(CONFIRM).set("Idempotency-Key", key).send(body);
    expect(again.status).toBe(201);
    expect(again.headers["idempotent-replayed"]).toBe("true");
    expect(again.body.id).toBe(first.body.id);
    expect(await entriesOf(user)).toHaveLength(1);

    // Conta como lançamento da pessoa, com a origem separada, e uma vez só.
    const events = track.mock.calls.filter(([name]) => name === "entry_created");
    track.mockRestore();
    expect(events).toHaveLength(1);
    expect(events[0]![1]).toMatchObject({ source: "assistant", kind: "expense", isFirst: true });
  });

  it("dois cliques ao mesmo tempo com a mesma chave gravam um gasto só", async () => {
    const user = await t.signIn("ana");
    const accountId = await addAccount(user, "checking", "Principal");
    const key = randomUUID();
    const body = { amount: 4_500, date: "2026-12-10", accountId };
    const results = await Promise.all(
      [1, 2].map(() => user.post(CONFIRM).set("Idempotency-Key", key).send(body)),
    );
    expect(results.map((res) => res.status)).toEqual([201, 201]);
    expect(await entriesOf(user)).toHaveLength(1);
  });

  it("sem a chave, sem conta ou com campo a mais: 400 e nada gravado", async () => {
    const user = await t.signIn("ana");
    const accountId = await addAccount(user, "checking", "Principal");
    const body = { amount: 4_500, date: "2026-12-10", accountId };
    const noKey = await user.post(CONFIRM).send(body);
    expect({ status: noKey.status, code: noKey.body.code }).toEqual({
      status: 400,
      code: "missing_idempotency_key",
    });
    for (const bad of [
      { ...body, accountId: null },
      { ...body, amount: 0 },
      { ...body, kind: "income" },
    ]) {
      const res = await user.post(CONFIRM).set("Idempotency-Key", randomUUID()).send(bad);
      expect(res.status).toBe(400);
    }
    expect(await entriesOf(user)).toHaveLength(0);
  });
});
