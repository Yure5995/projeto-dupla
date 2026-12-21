import { expect, test } from "@playwright/test";

// Ponta a ponta do dia a dia (RNF-QUA-04, primeiro pedaço): registrar um gasto e ver na lista do mês.
// Usa os dados de exemplo da web. O login está no login.spec.ts; o saldo no Início entra com o M3-13,
// quando o Início passar a ler os dados de verdade.
test("registrar um gasto e ver na lista do mês", async ({ page }) => {
  await page.goto("/lancamentos/novo");
  await expect(page.getByRole("heading", { level: 1, name: "Lançamento rápido" })).toBeVisible();
  await expect(page.getByText("Carregando…")).toHaveCount(0);

  const form = page.locator("form");
  await form.getByLabel("Gasto").check();
  await form.getByLabel("Valor (R$)").fill("45,90");
  await form.getByLabel("Descrição (opcional)").fill("Teste de ponta a ponta");
  await form.getByLabel("Já está pago").check();
  await form.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  // Pela navegação, sem recarregar: o dado de exemplo mora na página.
  await page.getByRole("link", { name: "Ver lançamentos" }).click();
  const item = page.getByRole("listitem").filter({ hasText: "Teste de ponta a ponta" });
  await expect(item).toBeVisible();
  await expect(item).toContainText("45,90");
});

test("valor inválido não salva e explica o que digitar", async ({ page }) => {
  await page.goto("/lancamentos/novo");
  await expect(page.getByText("Carregando…")).toHaveCount(0);

  const form = page.locator("form");
  await form.getByLabel("Valor (R$)").fill("abc");
  await form.getByRole("button", { name: "Salvar" }).click();

  await expect(form.getByRole("alert")).toHaveText("Digite o valor em reais, por exemplo 45,90.");
});

test("baixar o mês em CSV", async ({ page }) => {
  await page.goto("/lancamentos");
  await expect(page.getByText("Carregando…")).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar o mês em planilha (CSV)" }).click();
  const file = await download;

  expect(file.suggestedFilename()).toMatch(/^rumo-lancamentos-\d{4}-\d{2}-\d{2}\.csv$/);
  await expect(page.getByRole("status")).toContainText("Arquivo baixado.");
});
