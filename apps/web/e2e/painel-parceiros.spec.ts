import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { httpPartnersClient } from "../src/admin/partners/client";
import { formatRate, parseFee, parseRate } from "../src/admin/partners/format";

// Telas de encaminhamentos e parceiros do painel (M7-08, RF-ADM-03 e 04), com os dados de exemplo no formato das
// rotas do M7-07. As regras de verdade (auditoria, quem pode, vigência) estão nos testes da API.

async function enter(page: Page, path: string) {
  await page.goto("/painel");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números do e-mail").fill("000000");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Código de 6 números do app autenticador").fill("123456");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  const menu = page.getByRole("navigation", { name: "Menu do painel" });
  await expect(menu).toBeVisible();
  // Navega pelo menu: o painel de exemplo guarda a sessão só na memória da página.
  await menu.getByRole("link", { name: path }).click();
  await expect(page.getByRole("heading", { level: 1, name: path })).toBeVisible();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((node) => node.target.join(" "))])).toEqual([]);
}

const leadsList = (page: Page) => page.getByRole("list", { name: "Encaminhamentos" });
const leadItems = (page: Page) => leadsList(page).getByRole("listitem");

async function fillTerms(scope: Locator, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await scope.getByLabel(label).fill(value);
}

test("menu do painel leva às duas telas novas", async ({ page }) => {
  await enter(page, "Encaminhamentos");
  await expect(
    page.getByRole("navigation", { name: "Menu do painel" }).getByRole("link"),
  ).toHaveText(["Início", "Encaminhamentos", "Parceiros", "Métricas", "Conversas da IA"]);
  await expect(page.getByRole("link", { name: "Encaminhamentos" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("encaminhamentos: lista sem dado da pessoa, filtro por estado e parceiro e mais páginas", async ({
  page,
}) => {
  await enter(page, "Encaminhamentos");
  await expect(page.getByText("20 pedidos na tela")).toBeVisible();
  await expectAccessible(page);
  await expect(page.getByText("ana@exemplo.com")).toHaveCount(0);

  await page.getByRole("button", { name: "Carregar mais" }).click();
  await expect(page.getByText("26 pedidos na tela")).toBeVisible();
  await expect(page.getByRole("button", { name: "Carregar mais" })).toHaveCount(0);

  await page.getByLabel("Estado", { exact: true }).selectOption({ label: "Em conversa" });
  await expect(page.getByText("5 pedidos na tela")).toBeVisible();
  for (const item of await leadItems(page).all()) await expect(item).toContainText("Em conversa");

  await page
    .getByLabel("Parceiro", { exact: true })
    .selectOption({ label: "Consórcio Teste (fictício)" });
  await expect(page.getByText("Nenhum pedido com esse filtro.")).toBeVisible();

  await page.getByLabel("Estado", { exact: true }).selectOption({ label: "Falhou o envio" });
  await page.getByLabel("Parceiro", { exact: true }).selectOption({ label: "Todos" });
  await expect(leadItems(page).first()).toContainText("Ainda não chegou ao parceiro");
  await expect(leadItems(page).first().getByRole("button", { name: "Mudar estado" })).toHaveCount(
    0,
  );
});

test("encaminhamentos: muda o estado, e o erro não perde o estado escolhido", async ({ page }) => {
  await enter(page, "Encaminhamentos");
  await page.getByLabel("Estado", { exact: true }).selectOption({ label: "Contratou" });
  await expect(page.getByText("4 pedidos na tela")).toBeVisible();

  // O mais novo tem outro pedido aberto com o mesmo parceiro: não reabre.
  const blocked = leadItems(page).nth(0);
  await blocked.getByLabel("Novo estado").selectOption({ label: "Em conversa" });
  await blocked.getByRole("button", { name: "Mudar estado" }).click();
  await expect(blocked.getByRole("alert")).toContainText("já tem outro pedido aberto");
  await expect(blocked.getByLabel("Novo estado")).toHaveValue("in_conversation");
  await expect(blocked.getByRole("heading")).toContainText("Contratou");

  const other = leadItems(page).nth(1);
  await other.getByLabel("Novo estado").selectOption({ label: "Desistiu" });
  await other.getByRole("button", { name: "Mudar estado" }).click();
  await expect(other.getByRole("status")).toHaveText("Estado mudou para Desistiu.");
  await expect(other.getByRole("heading")).toContainText("Desistiu");
});

test("parceiros: taxas em % e R$, com a que vale hoje, a futura e o histórico", async ({
  page,
}) => {
  await enter(page, "Parceiros");
  const consortium = page.getByRole("table", { name: "Taxas de Consórcio Teste (fictício)" });
  await expect(consortium.getByRole("row")).toHaveCount(5);
  await expect(
    consortium.getByRole("row", { name: /Carro 01\/12\/2026 Vale hoje 80 meses 1% 15% 2%/ }),
  ).toBeVisible();
  await expect(consortium.getByRole("row", { name: /Carro 01\/06\/2026 Histórico/ })).toBeVisible();

  const financing = page.getByRole("table", { name: "Taxas de Financiamento Teste (fictício)" });
  await expect(
    financing.getByRole("row", { name: /Carro 01\/01\/2099 Ainda não vale/ }),
  ).toBeVisible();
  await expect(financing).toContainText("R$ 1.000,00");
  await expect(financing).toContainText("R$ 50,00");
  await expect(financing).toContainText("1,25%");
  await expect(page.getByText("c***@parceiro.test")).toBeVisible();
  await expectAccessible(page);
});

test("parceiros: cadastro com taxas, e erro da API não apaga o que foi digitado", async ({
  page,
}) => {
  await enter(page, "Parceiros");
  const form = page.getByRole("form", { name: "Novo parceiro" });
  await form.getByLabel("Nome").fill("Consórcio Azul");
  await form.getByLabel("Chave").fill("teste-consorcio");
  await form.getByLabel("E-mail de contato (opcional)").fill("contato@azul.test");
  await form.getByLabel("Fictício (só para teste)").check();
  const line = form.getByRole("group", { name: "Taxa 1" });
  await fillTerms(line, {
    "Prazo máximo (meses)": "100",
    "Comissão (%)": "abc",
    "Taxa de administração (%)": "16,5",
    "Fundo de reserva (%)": "2",
  });
  await form.getByRole("button", { name: "Cadastrar parceiro" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Taxa 1: Comissão: digite uma taxa de 0 a 100, como 1,5.",
  );

  await line.getByLabel("Comissão (%)").fill("1,5");
  await form.getByRole("button", { name: "Cadastrar parceiro" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Já existe um parceiro com essa chave. Use outra.",
  );
  await expect(form.getByLabel("Nome")).toHaveValue("Consórcio Azul");
  await expect(line.getByLabel("Comissão (%)")).toHaveValue("1,5");
  await expect(line.getByLabel("Taxa de administração (%)")).toHaveValue("16,5");

  await form.getByRole("button", { name: "Mais uma taxa" }).click();
  const second = form.getByRole("group", { name: "Taxa 2" });
  await second.getByLabel("Bem").selectOption({ label: "Moto" });
  await fillTerms(second, {
    "Prazo máximo (meses)": "60",
    "Comissão (%)": "1",
    "Taxa de administração (%)": "18",
    "Fundo de reserva (%)": "2",
  });
  await form.getByLabel("Chave").fill("consorcio-azul");
  await form.getByRole("button", { name: "Cadastrar parceiro" }).click();
  await expect(form.getByRole("status")).toHaveText("Consórcio Azul cadastrado.");
  await expect(form.getByLabel("Nome")).toHaveValue("");

  const table = page.getByRole("table", { name: "Taxas de Consórcio Azul" });
  await expect(
    table.getByRole("row", { name: /Carro .* Vale hoje 100 meses 1,5% 16,5% 2%/ }),
  ).toBeVisible();
  await expect(table.getByRole("row", { name: /Moto .* 60 meses/ })).toBeVisible();
  await expect(page.getByText("c***@azul.test")).toBeVisible();
});

test("parceiros: financiamento pede tarifas em R$ e a taxa nova entra com data", async ({
  page,
}) => {
  await enter(page, "Parceiros");
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Financiamento Teste (fictício)", exact: true }),
  });
  await card.getByRole("button", { name: "Cadastrar taxa" }).click();
  const form = page.getByRole("form", { name: "Cadastrar taxa de Financiamento Teste (fictício)" });
  await fillTerms(form, {
    "Vale a partir de": "2026-01-01",
    "Prazo máximo (meses)": "60",
    "Comissão (%)": "1",
    "Juros ao mês (%)": "1,9",
    "IOF (%)": "3",
    "Tarifas na contratação (R$)": "1.200,00",
    "Tarifas por mês (R$)": "45.90",
  });
  await form.getByRole("button", { name: "Cadastrar taxa" }).click();
  await expect(form.getByRole("alert")).toContainText("Essa taxa já está valendo");
  await expect(form.getByLabel("Tarifas na contratação (R$)")).toHaveValue("1.200,00");

  await form.getByLabel("Vale a partir de").fill("2099-06-01");
  await form.getByRole("button", { name: "Cadastrar taxa" }).click();
  await expect(form.getByRole("status")).toHaveText("Taxa cadastrada.");
  const table = card.getByRole("table");
  await expect(
    table.getByRole("row", {
      name: /Carro 01\/06\/2099 Ainda não vale 60 meses 1% 1,9% R\$\s1\.200,00 R\$\s45,90 3%/,
    }),
  ).toBeVisible();

  await fillTerms(form, {
    "Vale a partir de": "2099-06-01",
    "Prazo máximo (meses)": "60",
    "Comissão (%)": "1",
    "Juros ao mês (%)": "1,8",
    "IOF (%)": "3",
    "Tarifas na contratação (R$)": "0",
    "Tarifas por mês (R$)": "0",
  });
  await form.getByRole("button", { name: "Cadastrar taxa" }).click();
  await expect(form.getByRole("status")).toHaveText("Taxa futura corrigida.");
  await expect(
    table.getByRole("row", { name: /Carro 01\/06\/2099 .* 1,8% R\$\s0,00/ }),
  ).toBeVisible();
});

test("parceiros: muda nome, contato e se aparece, sem perder o que foi digitado no erro", async ({
  page,
}) => {
  await enter(page, "Parceiros");
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Consórcio Teste (fictício)", exact: true }),
  });
  await card.getByRole("button", { name: "Mudar dados" }).click();
  const form = page.getByRole("form", { name: "Mudar dados de Consórcio Teste (fictício)" });

  await form.getByRole("button", { name: "Salvar mudanças" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Nada mudou. Mude o nome, o e-mail ou se aparece no comparador.",
  );

  await form.getByLabel("Nome").fill("erro de rede");
  await form.getByLabel("Novo e-mail de contato").fill("outro@parceiro.test");
  await form.getByRole("button", { name: "Salvar mudanças" }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "Não deu para falar com o servidor. Tente de novo em instantes.",
  );
  await expect(form.getByLabel("Nome")).toHaveValue("erro de rede");
  await expect(form.getByLabel("Novo e-mail de contato")).toHaveValue("outro@parceiro.test");

  await form.getByLabel("Nome").fill("Consórcio Teste 2 (fictício)");
  await form.getByLabel("Aparece no comparador").uncheck();
  await form.getByRole("button", { name: "Salvar mudanças" }).click();
  await expect(
    page.getByRole("heading", { name: "Consórcio Teste 2 (fictício)", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("o***@parceiro.test")).toBeVisible();
  await expect(page.getByText("Fora do comparador")).toBeVisible();
});

test("taxas e valores no formato brasileiro", () => {
  expect(formatRate(150)).toBe("1,5%");
  expect(formatRate(1500)).toBe("15%");
  expect(formatRate(125)).toBe("1,25%");
  expect(formatRate(5)).toBe("0,05%");
  expect(parseRate("1,5")).toBe(150);
  expect(parseRate("1,50 %")).toBe(150);
  expect(parseRate("100")).toBe(10_000);
  expect(parseRate("100,01")).toBeNull();
  expect(parseRate("1.5")).toBeNull();
  expect(parseFee("R$ 1.000,00")).toBe(100_000);
  expect(parseFee("0")).toBe(0);
  expect(parseFee("45,9")).toBe(4590);
  expect(parseFee("45.90")).toBe(4590);
  expect(parseFee("-1")).toBeNull();
});

test("cliente da API: rotas, corpo e 201 de taxa nova", async () => {
  const calls: { path: string; init: RequestInit }[] = [];
  const original = globalThis.fetch;
  const partner = {
    id: "p1",
    key: "k",
    kind: "consortium",
    name: "P",
    fictitious: false,
    contactEmail: null,
    active: true,
    updatedAt: "",
    terms: [],
  };
  const answer = (status: number, body: unknown) => {
    globalThis.fetch = (async (path: string, init: RequestInit) => {
      calls.push({ path, init });
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  };
  try {
    answer(200, { items: [], nextCursor: null });
    expect(await httpPartnersClient.listLeads({ status: "sent", cursor: "c1" })).toEqual({
      ok: true,
      items: [],
      nextCursor: null,
    });
    expect(calls[0]).toMatchObject({
      path: "/api/v1/admin/partner-leads?limit=20&status=sent&cursor=c1",
      init: { method: "GET" },
    });

    answer(409, { code: "lead_not_sent", message: "Esse pedido ainda não chegou ao parceiro." });
    expect(await httpPartnersClient.changeLeadStatus("l/1", "gave_up")).toMatchObject({
      ok: false,
      code: "lead_not_sent",
    });
    expect(calls[1]).toMatchObject({
      path: "/api/v1/admin/partner-leads/l%2F1",
      init: { method: "PATCH", body: '{"status":"gave_up"}' },
    });

    const terms = {
      assetKind: "car" as const,
      validFrom: "2099-01-01",
      maxMonths: 80,
      commissionRate: 100,
      adminFeeRate: 1500,
      reserveFundRate: 200,
    };
    answer(201, partner);
    expect(await httpPartnersClient.saveTerms("p1", terms)).toMatchObject({
      ok: true,
      created: true,
    });
    answer(200, partner);
    expect(await httpPartnersClient.saveTerms("p1", terms)).toMatchObject({
      ok: true,
      created: false,
    });
    expect(calls[2]).toMatchObject({
      path: "/api/v1/admin/partners/p1/terms",
      init: { method: "PUT" },
    });

    answer(200, { items: "não é lista" });
    expect(await httpPartnersClient.listPartners()).toMatchObject({
      ok: false,
      code: "unexpected_error",
    });
  } finally {
    globalThis.fetch = original;
  }
});
