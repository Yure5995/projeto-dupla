import { expect, test, type Page } from "@playwright/test";

// Relatórios do mês (M3-25, RF-REL-01 a 04 e 06) com os dados de exemplo da web, calculados pelo motor.
// O relógio fica parado em 18/12/2026, para os valores do mock serem sempre os mesmos. As regras dos
// filtros de verdade têm testes na API (M3-24).

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
});

const card = (page: Page, title: string) =>
  page.locator("article", { has: page.getByRole("heading", { name: title }) });

test("a aba Controle leva para os relatórios", async ({ page }) => {
  await page.goto("/controle");
  await page.getByRole("link", { name: "Ver os relatórios do mês" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Relatórios" })).toBeVisible();
});

test("mostra os quatro relatórios e filtra pelo cartão", async ({ page }) => {
  await page.goto("/relatorios");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  const byCategory = card(page, "Gastos por categoria");

  await expect(byCategory).toContainText("3.285,00");
  await expect(byCategory.getByRole("img", { name: /^Moradia: R\$\s1\.600,00/ })).toBeVisible();
  await expect(byCategory.getByText("Sem categoria")).toBeVisible();
  await expect(card(page, "Maiores gastos do mês").getByRole("listitem").first()).toContainText(
    "Aluguel",
  );
  await expect(
    card(page, "Este mês e a média").getByRole("row", { name: /Alimentação/ }),
  ).toContainText("320,00");
  await expect(
    card(page, "Entradas e saídas nos últimos 12 meses").getByRole("img", {
      name: /^Entradas e saídas de janeiro de 2026 a dezembro de 2026/,
    }),
  ).toBeVisible();

  await page.getByLabel("Cartão").selectOption({ label: "Cartão Roxo" });
  await expect(page.getByText("1 filtro aplicado.")).toBeVisible();
  await expect(byCategory).toContainText("1.430,00");
  await expect(byCategory.getByText("Moradia")).toHaveCount(0);

  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(byCategory).toContainText("3.285,00");
});

test("troca de mês e não passa do mês de hoje", async ({ page }) => {
  await page.goto("/relatorios");
  const next = page.getByRole("button", { name: "Próximo mês" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(page.getByRole("navigation", { name: "novembro de 2026" })).toBeVisible();
  await expect(card(page, "Gastos por categoria")).toContainText("2.460,00");
  await expect(next).toBeEnabled();
});
