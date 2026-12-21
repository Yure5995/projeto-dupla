import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AiBudgetService } from "../src/ai/ai-budget.service";
import { AiClient } from "../src/ai/ai-client.service";
import { AiProvider, FakeAiProvider, OffAiProvider } from "../src/ai/ai-provider";
import type { AiRequest } from "../src/ai/ai.types";
import { PERSONAL_MARKERS as M, redactText, redactValue } from "../src/ai/personal-data";
import { ApiError } from "../src/common/api-error";
import { readEnv } from "../src/config/env";
import { startTestApp, type TestApp, type TestUser } from "./support/test-app";

// Cliente da IA (M5-02): tira os dados pessoais antes de enviar, respeita o teto do dia e nunca chama a
// IA de verdade nos testes (provedor falso).

const REAIS = 1_000_000n;

const ask = (text: string): AiRequest => ({
  instructions: "Você é o assistente do Rumo.",
  messages: [{ role: "user", text }],
});

async function unavailable(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).getStatus()).toBe(503);
  expect((error as ApiError).code).toBe("assistant_unavailable");
}

describe("dados pessoais antes da IA", () => {
  it("troca e-mail, CPF, CNPJ, telefone, cartão e conta pelos marcadores", () => {
    const text = redactText(
      "Sou ana.souza@exemplo.com, CPF 529.982.247-25 e 52998224725, CNPJ 12.345.678/0001-95, " +
        "fone (11) 91234-5678 ou +55 21 3456-7890, cartão 4111 1111 1111 1111, agência 1234 conta 12345-6, " +
        "c/c 9876-X e pix 123456789012.",
    );
    expect(text).toBe(
      `Sou ${M.email}, CPF ${M.document} e ${M.document}, CNPJ ${M.document}, ` +
        `fone ${M.phone} ou ${M.phone}, cartão ${M.account}, agência ${M.account} conta ${M.account}, ` +
        `c/c ${M.account} e pix ${M.account}.`,
    );
  });

  it("troca cada parte do nome da pessoa, como palavra inteira e sem diferença de maiúscula", () => {
    expect(redactText("ANA paula pagou o Ananias", ["Ana Paula de Souza"])).toBe(
      `${M.name} ${M.name} pagou o Ananias`,
    );
    expect(redactText("A Inês e a Inêsa", ["Inês"])).toBe(`A ${M.name} e a Inêsa`);
  });

  it("deixa valores, datas e palavras comuns como estão", () => {
    const text =
      "Gastei R$ 1.234,56 em 2026-12-20, paguei a conta de luz de 150,00 e o mercado de 89,90 no dia 05/12.";
    expect(redactText(text, ["Ana"])).toBe(text);
  });

  it("procura dentro de objetos e listas, sem mexer em números nem nas chaves", () => {
    expect(
      redactValue({ total: 123456789012, contas: [{ nome: "Conta da Ana", obs: "ana@x.com" }] }, [
        "Ana",
      ]),
    ).toEqual({ total: 123456789012, contas: [{ nome: `Conta da ${M.name}`, obs: M.email }] });
  });
});

describe("ids passam inteiros pelo filtro", () => {
  it("UUID com muitos números seguidos não vira número de conta", () => {
    const ids = [
      "9b2f0c1e-1234-4abc-8def-001234567890",
      "12345678-1234-4123-8123-123456789012",
      "0190f3a2-7c4e-7d1a-9b2f-3e5d6c7b8a90",
    ];
    for (const id of ids) {
      expect(redactText(id)).toBe(id);
      expect(redactText(`lançamento ${id}, conta 12345-6`)).toBe(
        `lançamento ${id}, conta ${M.account}`,
      );
    }
  });

  it("valores de chaves de id passam como estão, mesmo sem ser UUID", () => {
    expect(
      redactValue({ id: "123456789012", entryId: "4111111111111111", accountIds: ["987654321"] }),
    ).toEqual({ id: "123456789012", entryId: "4111111111111111", accountIds: ["987654321"] });
    expect(redactValue({ idade: "123456789012" })).toEqual({ idade: M.account });
  });

  it("o texto da pessoa não consegue imitar o lugar reservado de um id", () => {
    expect(redactText("\uE0000\uE001 e 52998224725")).toBe(` e ${M.document}`);
  });
});

describe("cliente da IA", () => {
  let t: TestApp;
  let ana: TestUser;
  let fake: FakeAiProvider;
  let client: AiClient;
  let budget: AiBudgetService;

  beforeAll(async () => {
    t = await startTestApp();
    ana = await t.signIn("ana");
    await t.prisma.user.update({ where: { id: ana.id }, data: { name: "Ana Paula Souza" } });
    fake = t.app.get(AiProvider) as FakeAiProvider;
    client = t.app.get(AiClient);
    budget = t.app.get(AiBudgetService);
  });

  afterAll(() => t.close());

  beforeEach(async () => {
    fake.reset();
    await t.prisma.aiSpendDay.deleteMany();
    await t.prisma.aiUserSpendDay.deleteMany();
  });

  it("nos testes o provedor é o falso, e em produção o falso não sobe", () => {
    expect(fake).toBeInstanceOf(FakeAiProvider);
    const base = {
      DATABASE_URL: "postgresql://x",
      DATA_ENCRYPTION_KEYS: "1:x",
      DATA_ENCRYPTION_CURRENT_KEY: "1",
      BLIND_INDEX_KEY: "x",
      SESSION_TOKEN_KEY: "x",
      MAIL_TRANSPORT: "resend",
      RESEND_API_KEY: "re_x",
      EMAIL_FROM: "Rumo <a@b.c>",
      NODE_ENV: "production",
    };
    expect(() => readEnv({ ...base, AI_PROVIDER: "fake" })).toThrow(/AI_PROVIDER/);
    expect(readEnv(base).AI_PROVIDER).toBe("off");
  });

  it("manda sem os dados pessoais da mensagem, das respostas anteriores e das funções", async () => {
    const reply = await client.complete(ana.id, {
      instructions: "Instruções fixas.",
      tools: [{ name: "saldos", description: "Saldos das contas", parameters: { type: "object" } }],
      messages: [
        {
          role: "user",
          text: "Oi, sou a Ana, meu e-mail é ana@exemplo.com e o CPF 529.982.247-25.",
        },
        {
          role: "assistant",
          text: "Olá, Ana Paula!",
          toolCalls: [{ id: "c1", name: "saldos", arguments: { titular: "Ana Paula Souza" } }],
        },
        {
          role: "tool",
          toolCallId: "c1",
          result: { contas: [{ nome: "Nubank da Souza", saldo: 150000, conta: "conta 12345-6" }] },
        },
      ],
    });

    expect(reply.text).toBe("Resposta de teste.");
    expect(fake.requests).toHaveLength(1);
    const sent = fake.requests[0]!;
    expect(sent.instructions).toBe("Instruções fixas.");
    expect(sent.tools).toHaveLength(1);
    expect(sent.messages).toEqual([
      { role: "user", text: `Oi, sou a ${M.name}, meu e-mail é ${M.email} e o CPF ${M.document}.` },
      {
        role: "assistant",
        text: `Olá, ${M.name} ${M.name}!`,
        toolCalls: [
          { id: "c1", name: "saldos", arguments: { titular: `${M.name} ${M.name} ${M.name}` } },
        ],
      },
      {
        role: "tool",
        toolCallId: "c1",
        result: {
          contas: [{ nome: `Nubank da ${M.name}`, saldo: 150000, conta: `conta ${M.account}` }],
        },
      },
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/ana@exemplo|529\.982|Souza|Paula/);
  });

  it("soma o custo de verdade no dia e solta a reserva", async () => {
    // Abaixo do teto padrão de cada pessoa (R$ 0,50).
    fake.costPerCallMicros = 400_000n;
    fake.reply({
      text: "ok",
      toolCalls: [],
      usage: { inputTokens: 10, outputTokens: 5, costMicros: 300_000n },
    });
    await client.complete(ana.id, ask("quanto sobrou?"));
    const row = await t.prisma.aiSpendDay.findFirstOrThrow();
    expect(row.spentMicros).toBe(300_000n);
    expect(row.reservedMicros).toBe(0n);
    expect(await budget.spentToday()).toBe(300_000n);
  });

  it("passou do teto do dia: fora do ar, e o pedido nem sai da API", async () => {
    const capped = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 3n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = 2n * REAIS;
    await capped.complete(ana.id, ask("primeira"));
    await unavailable(capped.complete(ana.id, ask("segunda")));
    expect(fake.requests).toHaveLength(1);

    fake.costPerCallMicros = 4n * REAIS;
    await t.prisma.aiSpendDay.deleteMany();
    await t.prisma.aiUserSpendDay.deleteMany();
    await unavailable(capped.complete(ana.id, ask("cara demais")));
    expect(fake.requests).toHaveLength(1);
  });

  it("pedidos ao mesmo tempo não passam do teto", async () => {
    const capped = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 5n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = 2n * REAIS;
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => capped.complete(ana.id, ask(`pergunta ${i}`))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(fake.requests).toHaveLength(2);
  });

  it("provedor com erro: fora do ar, e a reserva conta como gasta", async () => {
    fake.costPerCallMicros = 400_000n;
    fake.reply(new Error("provedor caiu"));
    await unavailable(client.complete(ana.id, ask("oi")));
    const row = await t.prisma.aiSpendDay.findFirstOrThrow();
    expect(row.spentMicros).toBe(400_000n);
    expect(row.reservedMicros).toBe(0n);
  });

  it("resposta que demora demais: fora do ar", async () => {
    const quick = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 5n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 50,
    });
    fake.reply(() => new Promise(() => undefined));
    await unavailable(quick.complete(ana.id, ask("oi")));
  });

  it("erro ao gravar o custo depois da resposta não conta o custo duas vezes", async () => {
    const settled: bigint[] = [];
    const failing = Object.create(budget) as AiBudgetService;
    failing.settle = async (_reservation, micros) => {
      settled.push(micros);
      throw new Error("banco caiu");
    };
    const capped = new AiClient(fake, failing, t.prisma, {
      dailyCapMicros: 5n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = REAIS;
    fake.reply({
      text: "ok",
      toolCalls: [],
      usage: { inputTokens: 1, outputTokens: 1, costMicros: 10n },
    });
    await expect(capped.complete(ana.id, ask("oi"))).rejects.toThrow("banco caiu");
    expect(settled).toEqual([10n]);
  });

  it("assistente desligado: fora do ar, sem mandar nada", async () => {
    const off = new AiClient(new OffAiProvider(), budget, t.prisma, {
      dailyCapMicros: 5n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 5_000,
    });
    await unavailable(off.complete(ana.id, ask("oi")));
    expect(fake.requests).toHaveLength(0);
  });
  it("cada pessoa tem o seu teto do dia, e o de uma não segura a outra", async () => {
    const bia = await t.signIn("bia");
    const capped = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 100n * REAIS,
      userDailyCapMicros: 3n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = 2n * REAIS;
    await capped.complete(ana.id, ask("primeira"));
    await unavailable(capped.complete(ana.id, ask("segunda")));
    await capped.complete(bia.id, ask("a da Bia passa"));
    expect(fake.requests).toHaveLength(2);
    expect(await budget.spentToday(undefined, ana.id)).toBe(2n * REAIS);
    expect(await budget.spentToday(undefined, bia.id)).toBe(2n * REAIS);
    expect(await budget.spentToday()).toBe(4n * REAIS);
  });

  it("pedidos ao mesmo tempo da mesma pessoa não passam do teto dela", async () => {
    const capped = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 100n * REAIS,
      userDailyCapMicros: 5n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = 2n * REAIS;
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => capped.complete(ana.id, ask(`pergunta ${i}`))),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    const mine = await t.prisma.aiUserSpendDay.findFirstOrThrow({ where: { userId: ana.id } });
    expect(mine.requests).toBe(2);
    expect(mine.reservedMicros).toBe(0n);
  });

  it("barrado no teto de todo mundo: a reserva da pessoa é desfeita", async () => {
    const capped = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 1n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = 2n * REAIS;
    await unavailable(capped.complete(ana.id, ask("oi")));
    expect(await t.prisma.aiUserSpendDay.count()).toBe(0);
  });

  it("resume o custo por pessoa sem devolver quem é quem", async () => {
    const bia = await t.signIn("bia2");
    const roomy = new AiClient(fake, budget, t.prisma, {
      dailyCapMicros: 100n * REAIS,
      userDailyCapMicros: 100n * REAIS,
      timeoutMs: 5_000,
    });
    fake.costPerCallMicros = 1n * REAIS;
    fake.reply(
      {
        text: "a",
        toolCalls: [],
        usage: { inputTokens: 1, outputTokens: 1, costMicros: 300_000n },
      },
      {
        text: "b",
        toolCalls: [],
        usage: { inputTokens: 1, outputTokens: 1, costMicros: 100_000n },
      },
      {
        text: "c",
        toolCalls: [],
        usage: { inputTokens: 1, outputTokens: 1, costMicros: 200_000n },
      },
    );
    await roomy.complete(ana.id, ask("um"));
    await roomy.complete(ana.id, ask("dois"));
    await roomy.complete(bia.id, ask("três"));
    const summary = await budget.costSummary("2000-01-01", "2999-12-31", 500_000n);
    expect(summary).toEqual({
      users: 2,
      requests: 3,
      totalMicros: 600_000n,
      averagePerUserMicros: 300_000n,
      maxUserDayMicros: 400_000n,
      // Ana gastou R$ 0,40 em 2 pedidos: mais um do mesmo tamanho (R$ 0,20) passaria do teto de R$ 0,50.
      userDaysAtCap: 1,
    });
    expect(
      JSON.stringify(summary, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v)),
    ).not.toContain(ana.id);
  });

  it("a conta apagada leva junto o custo dela", async () => {
    const caio = await t.signIn("caio");
    await client.complete(caio.id, ask("oi"));
    expect(await t.prisma.aiUserSpendDay.count({ where: { userId: caio.id } })).toBe(1);
    await t.prisma.user.delete({ where: { id: caio.id } });
    expect(await t.prisma.aiUserSpendDay.count({ where: { userId: caio.id } })).toBe(0);
  });
});
