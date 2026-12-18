import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createHttpRecurrencesClient } from "../src/recurrences/client";

// Contas recorrentes (M2-18, RF-LAN-06 e RNF-DAD-08) com os dados de exemplo da web. O relógio fica parado
// em 18/12/2026, para as datas geradas serem sempre as mesmas. As regras de verdade têm testes na API.

const listOf = (page: Page, name: string) =>
  page.getByRole("region", { name: `Lançamentos de ${name}` });

async function choose(page: Page, scope: "Só esta" | "Esta e as próximas", amount: string) {
  await page.getByRole("radio", { name: scope, exact: true }).check();
  const form = page.getByRole("form", { name: /^Editar/ });
  await form.getByLabel("Valor (R$)").fill(amount);
  await form.getByRole("button", { name: "Salvar" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
  await page.goto("/recorrentes");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});

test("a aba Controle leva para as contas recorrentes", async ({ page }) => {
  await page.goto("/controle");
  await page.getByRole("link", { name: "Ver e cadastrar contas recorrentes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contas recorrentes" })).toBeVisible();
});

test("cadastrar uma conta que termina depois de 2 vezes", async ({ page }) => {
  await page.getByLabel("Valor (R$)").fill("150,00");
  await page.getByLabel("Categoria").selectOption({ label: "Moradia" });
  await page.getByLabel("Nome (opcional)").fill("Luz");
  await page.getByLabel("Primeira data").fill("2026-12-31");
  await page.getByLabel("Termina").selectOption("count");
  await page.getByLabel("Quantas vezes").fill("2");
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByRole("status")).toHaveText("Luz cadastrada.");
  await expect(page.getByText("2 vezes, desde 31/12/2026")).toBeVisible();
  await page.getByRole("button", { name: "Ver e editar Luz" }).click();
  const rows = listOf(page, "Luz").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText("31/01/2027");
  await expect(rows.nth(1)).toContainText("150,00");
});

test("o cadastro explica o que falta", async ({ page }) => {
  const save = page.getByRole("button", { name: "Salvar" });
  const alert = page.locator("form").getByRole("alert");
  await save.click();
  await expect(alert).toHaveText("Digite o valor em reais, por exemplo 120,00.");

  await page.getByLabel("Valor (R$)").fill("50");
  await page.getByLabel("Primeira data").fill("2028-01-10");
  await save.click();
  await expect(alert).toHaveText("Escolha uma primeira data até 18/12/2027.");

  await page.getByLabel("Primeira data").fill("2027-01-10");
  await page.getByLabel("Termina").selectOption("date");
  await page.getByLabel("Última data").fill("2027-01-09");
  await save.click();
  await expect(alert).toHaveText("A última data não pode ser antes da primeira.");

  await page.getByLabel("Termina").selectOption("count");
  await page.getByLabel("Quantas vezes").fill("0");
  await save.click();
  await expect(alert).toHaveText("Diga quantas vezes, de 1 a 1200.");
});

test("editar só esta muda um mês, e ela não aceita mais as próximas", async ({ page }) => {
  await page.getByRole("button", { name: "Ver e editar Aluguel" }).click();
  await page.getByRole("button", { name: "Editar Aluguel de 10/01/2027" }).click();
  await choose(page, "Só esta", "1.300,00");

  await expect(page.getByRole("status")).toHaveText("Pronto. Mudou só a de 10/01/2027.");
  const rows = listOf(page, "Aluguel").getByRole("listitem");
  await expect(rows.filter({ hasText: "10/01/2027" })).toContainText("1.300,00");
  await expect(rows.filter({ hasText: "10/02/2027" })).toContainText("1.200,00");

  await page.getByRole("button", { name: "Editar Aluguel de 10/01/2027" }).click();
  await expect(page.getByRole("radio", { name: "Esta e as próximas" })).toHaveCount(0);
  await expect(page.getByText("a mudança vale só para ela")).toBeVisible();
});

test("editar esta e as próximas muda dali em diante", async ({ page }) => {
  await page.getByRole("button", { name: "Ver e editar Aluguel" }).click();
  await page.getByRole("button", { name: "Editar Aluguel de 10/02/2027" }).click();
  await choose(page, "Esta e as próximas", "1.450,00");

  await expect(page.getByRole("status")).toHaveText(
    "Pronto. A mudança vale de 10/02/2027 em diante.",
  );
  const rows = listOf(page, "Aluguel").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("10/02/2027");
  await expect(rows.nth(0)).toContainText("1.450,00");
  await expect(rows.nth(1)).toContainText("10/03/2027");
  await expect(rows.nth(1)).toContainText("1.450,00");
  // A parte antiga continua na lista até acabar, com o valor antigo.
  await expect(page.getByText("2 vezes, desde 10/12/2026")).toBeVisible();
});

test("conta anual sem lançamento pronto muda da próxima data em diante", async ({ page }) => {
  await page.getByLabel("Valor (R$)").fill("900");
  await page.getByLabel("Nome (opcional)").fill("IPVA");
  await page.getByLabel("Repete").selectOption({ label: "Todo ano" });
  await page.getByLabel("Primeira data").fill("2027-06-20");
  await page.getByRole("button", { name: "Salvar" }).click();

  await page.getByRole("button", { name: "Ver e editar IPVA" }).click();
  await expect(page.getByText("Ainda não há lançamentos neste período.")).toBeVisible();
  await page.getByRole("button", { name: "Editar IPVA de 20/06/2027" }).click();
  const form = page.getByRole("form", { name: "Editar IPVA de 20/06/2027" });
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Você ainda não mudou nada.");
  await form.getByLabel("Valor (R$)").fill("950");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("status")).toContainText("20/06/2027 em diante");
  await expect(page.getByText("950,00")).toBeVisible();
});

test("apagar pede confirmação", async ({ page }) => {
  await page.getByRole("button", { name: "Apagar Internet" }).click();
  const confirm = page.getByRole("group", { name: "Apagar Internet?" });
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: "Ver e editar Internet" })).toBeVisible();

  await page.getByRole("button", { name: "Apagar Internet" }).click();
  await confirm.getByRole("button", { name: "Sim, apagar" }).click();
  await expect(page.getByRole("status")).toHaveText("Internet não se repete mais.");
  await expect(page.getByRole("button", { name: "Ver e editar Internet" })).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  const theme = colorScheme === "dark" ? "escuro" : "claro";
  test(`a tela e os formulários não têm falha de acessibilidade no tema ${theme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    const check = async () =>
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze()
      ).violations.map((v) => v.id);
    expect(await check()).toEqual([]);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.locator("form").getByRole("alert")).toBeVisible();
    await page.getByRole("button", { name: "Apagar Internet" }).click();
    expect(await check()).toEqual([]);
    await page.getByRole("button", { name: "Ver e editar Aluguel" }).click();
    await page.getByRole("button", { name: "Editar Aluguel de 10/01/2027" }).click();
    await page.getByRole("radio", { name: "Esta e as próximas" }).check();
    expect(await check()).toEqual([]);
    await page.screenshot({ path: test.info().outputPath("tela.png"), fullPage: true });
  });
}

test("com a API, junta as páginas e separa os lançamentos da conta", async () => {
  const asked: string[] = [];
  const original = globalThis.fetch;
  const entry = (id: string, date: string, recurrenceId: string) => ({ id, date, recurrenceId });
  globalThis.fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const body = url.includes("cursor=")
      ? { items: [entry("a", "2026-12-10", "r1")], nextCursor: null }
      : {
          items: [entry("b", "2027-01-10", "r1"), entry("c", "2027-01-05", "r2")],
          nextCursor: "x",
        };
    return Response.json(body);
  };
  try {
    const result = await createHttpRecurrencesClient("2026-12-18").entries("r1");
    expect(result.ok && result.value.map((e) => e.id)).toEqual(["a", "b"]);
  } finally {
    globalThis.fetch = original;
  }
  expect(asked).toEqual([
    "/api/v1/entries?from=2026-12-01&to=2027-03-31&limit=100",
    "/api/v1/entries?from=2026-12-01&to=2027-03-31&limit=100&cursor=x",
  ]);
});
