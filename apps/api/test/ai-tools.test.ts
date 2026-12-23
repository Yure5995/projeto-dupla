import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AiClient } from "../src/ai/ai-client.service";
import { AiProvider, FakeAiProvider } from "../src/ai/ai-provider";
import type { AiMessage, AiToolCall } from "../src/ai/ai.types";
import { AiToolbox, MAX_TOOL_CALLS } from "../src/ai/tools/ai-toolbox";
import { BudgetsService } from "../src/budgets/budgets.service";
import { addDaysCivil, todayInSaoPaulo } from "../src/common/civil-date";
import { startTestApp, type TestApp, type TestUser } from "./support/test-app";

// Ferramentas de leitura do assistente (M5-03): números do motor, do espaço da pessoa da sessão, sem o
// extrato nem texto livre, e testadas com o provedor falso (nunca a IA de verdade).

let t: TestApp;
let toolbox: AiToolbox;
let fake: FakeAiProvider;

beforeAll(async () => {
  t = await startTestApp();
  toolbox = t.app.get(AiToolbox);
  fake = t.app.get(AiProvider) as FakeAiProvider;
});
afterAll(() => t.close());
beforeEach(() => fake.reset());

const today = todayInSaoPaulo();
const month = today.slice(0, 7);
let callId = 0;
const call = (name: string, args: unknown = {}): AiToolCall => ({
  id: `call_${++callId}`,
  name,
  arguments: args,
});

async function runOne(userId: string, name: string, args: unknown = {}) {
  const [message] = await toolbox.run(userId, [call(name, args)]);
  return (message as Extract<AiMessage, { role: "tool" }>).result as Record<string, unknown>;
}

/** Textos livres que a pessoa escreveu e que nunca podem ir para a IA. */
const PRIVATE = ["Nubank", "Joana", "Carlos", "Joaquim", "Prado", "529.982.247-25", "Salário"];

/** Ana com uma conta, salário, mercado pago, conta de luz a pagar, limite estourado e um consignado. */
async function ana(): Promise<{ user: TestUser; accountId: string; groceriesId: string }> {
  const user = await t.signIn("ana");
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Nubank da Joana Prado", openingBalance: 100_000 });
  expect(account.status).toBe(201);
  const accountId = account.body.id as string;
  const { spaceId } = await t.prisma.spaceMember.findFirstOrThrow({ where: { userId: user.id } });
  const category = async (systemKey: string) =>
    (await t.prisma.category.findFirstOrThrow({ where: { spaceId, systemKey } })).id;
  const groceriesId = await category("groceries");
  const entry = async (body: Record<string, unknown>) =>
    expect((await user.post("/v1/entries").send({ accountId, date: today, ...body })).status).toBe(
      201,
    );
  await entry({ kind: "income", amount: 500_000, description: "Salário da firma do Carlos" });
  await entry({
    kind: "expense",
    amount: 120_000,
    categoryId: groceriesId,
    description: "Pix para Joana Prado 529.982.247-25",
  });
  await entry({
    kind: "expense",
    amount: 18_000,
    paid: false,
    dueOn: addDaysCivil(today, 3),
    categoryId: await category("electricity"),
    description: "Luz da casa do Carlos",
  });
  expect(
    (
      await user
        .put(`/v1/budgets/${month}`)
        .send({ limits: [{ categoryId: groceriesId, amount: 100_000 }] })
    ).status,
  ).toBe(200);
  const diagnosis = await user.post("/v1/diagnosis").send({
    goal: "car",
    durationSeconds: 60,
    incomes: [],
    fixedExpenses: [],
    debts: [
      {
        kind: "payroll_loan",
        description: "Empréstimo com o tio Joaquim",
        monthlyPayment: 45_000,
        remainingInstallments: 30,
        remainingPrincipal: 1_000_000,
        monthlyRate: 180,
      },
      {
        kind: "credit_card",
        description: "Cartão da Joana",
        monthlyPayment: 20_000,
        remainingInstallments: 5,
        remainingPrincipal: null,
        monthlyRate: null,
      },
    ],
  });
  expect(diagnosis.status).toBe(201);
  return { user, accountId, groceriesId };
}

describe("lista das ferramentas", () => {
  it("as 6 de leitura, com argumentos fechados em JSON Schema", () => {
    // O "propor lançamento" (M5-07) entra depois delas e tem os testes dele em ai-entry-proposals.test.ts.
    const tools = toolbox.definitions().filter((tool) => tool.name !== "propor_lancamento");
    expect(tools.map((tool) => tool.name)).toEqual([
      "retrato_do_mes",
      "saldos",
      "orcamento",
      "fluxo_de_caixa",
      "dividas",
      "plano_escolhido",
    ]);
    for (const tool of tools) {
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.parameters).toMatchObject({ type: "object", additionalProperties: false });
      expect(tool.parameters).not.toHaveProperty("$schema");
      // Nenhuma pede espaço, pessoa ou conta: a API usa sempre a pessoa da sessão.
      expect(JSON.stringify(tool.parameters)).not.toMatch(/space|user|account/i);
    }
    expect(tools[0]!.parameters).toMatchObject({
      properties: { month: { type: "string", pattern: expect.any(String) } },
    });
    expect(tools[3]!.parameters).toMatchObject({
      properties: { days: { type: "integer", minimum: 1, maximum: 90 } },
    });
  });

  it("não aceita nome repetido nem nome que o provedor recusa", () => {
    const base = { description: "x", args: toolbox as never, run: async () => null };
    expect(() => toolbox.register({ ...base, name: "saldos" })).toThrow(/repetida/);
    expect(() => toolbox.register({ ...base, name: "Saldos da Ana" })).toThrow(/inválido/);
  });
});

describe("números do motor, do espaço da pessoa", () => {
  it("cada ferramenta devolve os números já calculados, em centavos e em reais", async () => {
    const { user, accountId, groceriesId } = await ana();

    const summary = (await runOne(user.id, "retrato_do_mes")) as {
      income: { cents: number };
      expense: { cents: number };
      surplus: { cents: number };
      owed: { cents: number };
      debtsWithoutBalance: number;
    };
    expect(summary).toMatchObject({
      month,
      income: { cents: 500_000, brl: "R$\u00a05.000,00" },
      expense: { cents: 138_000, brl: "R$\u00a01.380,00" },
      surplus: { cents: 362_000 },
      // A conta de luz a pagar e o saldo do consignado; o cartão sem saldo fica de fora e é contado.
      owed: { cents: 1_018_000, brl: "R$\u00a010.180,00" },
      debtsWithoutBalance: 1,
    });
    // O mesmo número que o Início mostra.
    const home = await user.get("/v1/home/summary");
    expect(home.body).toMatchObject({
      income: summary.income.cents,
      expense: summary.expense.cents,
      surplus: summary.surplus.cents,
      owed: summary.owed.cents,
      debtsWithoutBalance: summary.debtsWithoutBalance,
    });

    expect(await runOne(user.id, "saldos")).toEqual({
      total: { cents: 480_000, brl: "R$\u00a04.800,00" },
      accounts: [
        {
          id: accountId,
          kind: "checking",
          kindLabel: "conta corrente",
          balance: { cents: 480_000, brl: "R$\u00a04.800,00" },
        },
      ],
    });

    const budget = await runOne(user.id, "orcamento", { month });
    expect(budget).toMatchObject({ month, exists: true });
    expect(budget.categories).toEqual([
      {
        categoryId: groceriesId,
        name: "Mercado",
        limit: { cents: 100_000, brl: "R$\u00a01.000,00" },
        spent: { cents: 120_000, brl: "R$\u00a01.200,00" },
        remaining: { cents: -20_000, brl: "-R$\u00a0200,00" },
        used: "120%",
        level: "exceeded",
        levelLabel: "passou do limite",
      },
    ]);

    const flow = await runOne(user.id, "fluxo_de_caixa", { days: 10 });
    expect(flow).toMatchObject({
      today,
      days: 10,
      hasCashAccounts: true,
      opening: { cents: 480_000 },
      firstNegative: null,
      closing: { date: addDaysCivil(today, 10), balance: { cents: 462_000 } },
    });
    expect(flow.movements).toEqual([
      {
        date: addDaysCivil(today, 3),
        inflow: { cents: 0, brl: "R$\u00a00,00" },
        outflow: { cents: 18_000, brl: "R$\u00a0180,00" },
        balance: { cents: 462_000, brl: "R$\u00a04.620,00" },
      },
    ]);

    const debts = await runOne(user.id, "dividas");
    expect(debts).toMatchObject({
      totalMonthlyPayment: { cents: 65_000 },
      debts: [
        {
          kind: "payroll_loan",
          kindLabel: "consignado",
          monthlyPayment: { cents: 45_000, brl: "R$\u00a0450,00" },
          remainingInstallments: 30,
          remainingPrincipal: { cents: 1_000_000 },
          monthlyRate: "1,8%",
          estimatedMonthlyInterest: { cents: 18_000 },
        },
        {
          kind: "credit_card",
          kindLabel: "cartão de crédito",
          remainingPrincipal: null,
          monthlyRate: null,
          estimatedMonthlyInterest: null,
        },
      ],
    });
    expect(debts.mostExpensiveKnownDebtId).toBe((debts.debts as { id: string }[])[0]!.id);
  });

  it("plano escolhido: nada antes da escolha, depois a opção como saiu do comparador", async () => {
    const { user } = await ana();
    expect(await runOne(user.id, "plano_escolhido")).toEqual({ chosen: false });

    const desiredMonth = addDaysCivil(`${month}-01`, 800).slice(0, 7);
    expect(
      (
        await user
          .post("/v1/goal")
          .send({ kind: "car", target: 5_000_000, initial: 1_000_000, desiredMonth })
      ).status,
    ).toBe(201);
    const chosen = await user.post("/v1/plan").send({ path: "savings" });
    expect(chosen.status, JSON.stringify(chosen.body)).toBe(201);
    const { plan: view } = (await user.get("/v1/plan")).body as {
      plan: { option: { termMonths: number; totalCost: number } };
    };

    const plan = await runOne(user.id, "plano_escolhido");
    expect(plan).toMatchObject({
      chosen: true,
      path: "savings",
      pathLabel: "juntar",
      goal: {
        kind: "car",
        kindLabel: "carro",
        target: { cents: 5_000_000, brl: "R$\u00a050.000,00" },
        saved: { cents: 1_000_000 },
        desiredMonth,
      },
      termMonths: view.option.termMonths,
      totalCost: { cents: view.option.totalCost },
      partner: null,
      commission: null,
    });
    expect(JSON.stringify(plan)).not.toMatch(/"id"|partnerId|goalId/);
  });

  it("nunca manda o nome da conta, a descrição do lançamento ou da dívida", async () => {
    const { user } = await ana();
    const results = await toolbox.run(
      user.id,
      toolbox.definitions().map((tool) => call(tool.name)),
    );
    const sent = JSON.stringify(results);
    for (const text of PRIVATE) expect(sent).not.toContain(text);
    expect(sent).not.toMatch(/description|note|"name":"(?!Mercado)/);
  });

  it("a Bia não vê nada da Ana", async () => {
    const { accountId } = await ana();
    const bia = await t.signIn("bia");
    const results = await toolbox.run(
      bia.id,
      toolbox.definitions().map((tool) => call(tool.name)),
    );
    const sent = JSON.stringify(results);
    expect(sent).not.toContain(accountId);
    expect(await runOne(bia.id, "saldos")).toEqual({
      total: { cents: 0, brl: "R$\u00a00,00" },
      accounts: [],
    });
    expect(await runOne(bia.id, "dividas")).toMatchObject({ debts: [] });
    expect(await runOne(bia.id, "retrato_do_mes")).toMatchObject({
      income: { cents: 0 },
      expense: { cents: 0 },
    });
    expect(await runOne(bia.id, "fluxo_de_caixa")).toMatchObject({
      hasCashAccounts: false,
      movements: [],
      closing: null,
    });
  });
});

describe("o que a IA pede errado volta como erro, sem derrubar a conversa", () => {
  it("argumento fora do formato, a mais ou em texto JSON", async () => {
    const user = await t.signIn("cris");
    expect(await runOne(user.id, "retrato_do_mes", { month: "2026-13" })).toMatchObject({
      error: "invalid_arguments",
      issues: ["month: invalid_format"],
    });
    // Ninguém escolhe o espaço pela IA.
    expect(await runOne(user.id, "saldos", { spaceId: "outro" })).toMatchObject({
      error: "invalid_arguments",
    });
    expect(await runOne(user.id, "fluxo_de_caixa", { days: 400 })).toMatchObject({
      error: "invalid_arguments",
    });
    // O valor que veio não volta na mensagem de erro.
    expect(
      JSON.stringify(await runOne(user.id, "retrato_do_mes", { month: "ana@x.com" })),
    ).not.toContain("ana@x.com");
    expect(await runOne(user.id, "retrato_do_mes", `{"month":"${month}"}`)).toMatchObject({
      month,
    });
    expect(await runOne(user.id, "saldos", null)).toMatchObject({ accounts: [] });
  });

  it("ferramenta que não existe, pedidos demais e falha na leitura", async () => {
    const user = await t.signIn("davi");
    expect(await runOne(user.id, "apagar_tudo")).toMatchObject({ error: "unknown_tool" });

    const many = Array.from({ length: MAX_TOOL_CALLS + 2 }, () => call("saldos"));
    const answers = await toolbox.run(user.id, many);
    expect(answers.map((m) => (m as { toolCallId: string }).toolCallId)).toEqual(
      many.map((c) => c.id),
    );
    expect(
      answers.filter(
        (m) => (m as { result: { error?: string } }).result.error === "too_many_calls",
      ),
    ).toHaveLength(2);

    const spy = vi
      .spyOn(t.app.get(BudgetsService), "get")
      .mockRejectedValueOnce(new Error("banco fora"));
    expect(await runOne(user.id, "orcamento")).toEqual({
      error: "unavailable",
      message: "Não deu para ler esses números agora.",
    });
    spy.mockRestore();
  });
});

describe("com o cliente da IA e o provedor falso", () => {
  it("a IA pede a função, a API roda e o resultado volta inteiro pelo filtro", async () => {
    const { user, accountId } = await ana();
    const ai = t.app.get(AiClient);
    const usage = { inputTokens: 10, outputTokens: 5, costMicros: 1_000n };
    const asked = call("saldos");
    fake.reply(
      { text: "", toolCalls: [asked], usage },
      { text: "Você tem R$ 4.800,00 na conta corrente.", toolCalls: [], usage },
    );

    const instructions = "Você é o assistente do Rumo.";
    const tools = toolbox.definitions();
    const question: AiMessage = { role: "user", text: "Quanto eu tenho na conta?" };
    const first = await ai.complete(user.id, { instructions, messages: [question], tools });
    const results = await toolbox.run(user.id, first.toolCalls);
    expect(results).toHaveLength(1);
    const second = await ai.complete(user.id, {
      instructions,
      tools,
      messages: [
        question,
        { role: "assistant", text: first.text, toolCalls: first.toolCalls },
        ...results,
      ],
    });
    expect(second.text).toContain("R$ 4.800,00");

    expect(fake.requests[0]!.tools).toEqual(tools);
    const sent = fake.requests[1]!.messages;
    // O id da função e o da conta chegam inteiros, e os números passam sem mudança pelo filtro.
    expect(sent[1]).toMatchObject({
      role: "assistant",
      toolCalls: [{ id: asked.id, name: "saldos" }],
    });
    expect(sent[2]).toEqual(results[0]);
    expect(JSON.stringify(sent[2])).toContain(accountId);
    for (const text of PRIVATE) expect(JSON.stringify(fake.requests)).not.toContain(text);
  });
});
