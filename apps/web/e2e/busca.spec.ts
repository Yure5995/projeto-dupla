import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Busca de lançamentos (M3-26, RF-BUS-01) na tela de lançamentos, com os dados de exemplo.

async function open(page: Page) {
  await page.goto("/lancamentos");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  return page.getByRole("search");
}

const item = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ hasText: name }).first();

test("buscar por texto e por valor, e limpar a busca", async ({ page }) => {
  const search = await open(page);
  const field = search.getByLabel("Buscar lançamento");

  // Pela categoria: o gasto sem descrição aparece com o nome "Mercado".
  await field.fill("MERCADO");
  await search.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByText("Resultados para “MERCADO” em todos os meses")).toBeVisible();
  await expect(item(page, "Mercado")).toBeVisible();
  await expect(item(page, "Aluguel")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Mês anterior/ })).toHaveCount(0);

  // Pelo valor: "1200" acha de R$ 1.200,00 a R$ 1.200,99; "1.200,00" acha o valor exato.
  await field.fill("1200");
  await field.press("Enter");
  await expect(item(page, "Aluguel")).toBeVisible();
  await expect(item(page, "Salário")).toHaveCount(0);
  await field.fill("1.200,00");
  await field.press("Enter");
  await expect(item(page, "Aluguel")).toBeVisible();

  await field.fill("nada parecido");
  await field.press("Enter");
  await expect(page.getByText("Nenhum lançamento encontrado para essa busca.")).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await search.getByRole("button", { name: "Limpar busca" }).click();
  await expect(field).toHaveValue("");
  await expect(page.getByRole("button", { name: /Mês anterior/ })).toBeVisible();
  await expect(item(page, "Salário")).toBeVisible();
  await expect(item(page, "Aluguel")).toBeVisible();
});
