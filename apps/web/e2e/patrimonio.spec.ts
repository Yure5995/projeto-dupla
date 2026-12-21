import { expect, test } from "@playwright/test";

// Patrimônio (M3-29, RF-PAT-01 e 02): chegar pela aba Mais, cadastrar um bem, atualizar o valor e arquivar.
// Sem a API, a tela usa o mock em memória (só investimentos e bens).
test("cadastrar um bem, atualizar o valor e arquivar", async ({ page }) => {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Ver o que você tem e o que deve" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Patrimônio" })).toBeVisible();
  const summary = page.locator("article", {
    has: page.getByRole("heading", { name: "Seu patrimônio" }),
  });
  const assets = page.locator("article", { has: page.getByRole("heading", { name: "Bens" }) });

  await page.getByLabel("Tipo").selectOption("asset");
  await page.getByLabel("Nome").fill("Carro");
  await page.getByLabel("Valor hoje (R$)").fill("45.000,00");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  await expect(page.getByText("Carro entrou no seu patrimônio.")).toBeVisible();
  await expect(summary).toContainText("45.000,00");

  await assets.getByRole("button", { name: "Atualizar valor" }).click();
  await page.getByLabel("Novo valor de Carro (R$)").fill("40.000");
  await page.getByRole("button", { name: "Salvar valor" }).click();
  await expect(page.getByText("Valor de Carro atualizado.")).toBeVisible();
  await expect(summary).toContainText("40.000,00");

  await assets.getByRole("button", { name: "Arquivar" }).click();
  await expect(assets.getByText("Você ainda não cadastrou nenhum bem.")).toBeVisible();
  await expect(summary).toContainText("0,00");
});

test("recusa valor que não é em reais", async ({ page }) => {
  await page.goto("/patrimonio");
  await page.getByLabel("Nome").fill("Tesouro");
  await page.getByLabel("Valor hoje (R$)").fill("dez mil");
  await page.getByRole("button", { name: "Cadastrar" }).click();
  // O Next também tem um `role="alert"` (o anúncio de rota), então filtra pelo texto.
  await expect(
    page.getByRole("alert").filter({ hasText: "Informe o valor em reais, como 45.000,00." }),
  ).toBeVisible();
});
