import { expect, test } from "@playwright/test";

// Contas (M2-17, RF-CTA-01, 02, 04, 05), com os dados de exemplo.
test("cadastrar, ajustar, arquivar e ver no Controle", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/controle");
  await page.getByRole("link", { name: "Contas e saldos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Contas" })).toBeVisible();
  const total = page.locator("article").filter({ hasText: "Saldo total" });
  await expect(total).toContainText("2.450,00");

  // Ponto fora do lugar não vira milhar. "1000.50" vale R$ 1.000,50, e nunca R$ 100.050,00.
  await page.getByLabel("Tipo").selectOption("savings");
  await page.getByLabel("Nome da conta").fill("Reserva");
  await page.getByLabel("Saldo inicial (R$)").fill("10.5000");
  await page.getByRole("button", { name: "Cadastrar conta" }).click();
  await expect(page.getByText("Digite o saldo em reais.")).toBeVisible();

  await page.getByLabel("Saldo inicial (R$)").fill("1000.50");
  await page.getByRole("button", { name: "Cadastrar conta" }).click();
  await expect(page.getByText("Conta Reserva cadastrada.")).toBeVisible();
  await expect(total).toContainText("3.450,50");

  const row = page.getByRole("listitem").filter({ hasText: "Reserva" });
  await row.getByRole("button", { name: "Ajustar saldo de Reserva" }).click();
  await row.getByLabel("Saldo no banco (R$)").fill("50");
  await row.getByLabel("Esse saldo está negativo").check();
  await row.getByRole("button", { name: "Salvar ajuste" }).click();
  await expect(page.getByText("Saldo de Reserva ajustado.")).toBeVisible();
  await expect(total).toContainText("2.400,00");

  // Vai pela navegação, sem recarregar: o mock mora na página.
  await page.getByRole("link", { name: "Controle", exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Reserva" })).toContainText("50,00");
  await page.getByRole("link", { name: "Ver contas" }).click();

  await page.getByRole("button", { name: "Arquivar Reserva" }).click();
  await expect(page.getByText("Conta Reserva arquivada.")).toBeVisible();
  await expect(row).toHaveCount(0);
  await expect(total).toContainText("2.450,00");
  await page.getByLabel("Mostrar arquivadas (1)").check();
  await page.getByRole("button", { name: "Desarquivar Reserva" }).click();
  await expect(page.getByText("Conta Reserva de volta.")).toBeVisible();
  await expect(total).toContainText("2.400,00");
});

// M2-23: renomear pela tela; nome repetido é recusado e o novo nome aparece na lista.
test("renomear uma conta e recusar nome repetido", async ({ page }) => {
  await page.goto("/contas");
  const row = page.getByRole("listitem").filter({ hasText: "Carteira digital" });
  await row.getByRole("button", { name: "Renomear Carteira digital" }).click();
  await row.getByLabel("Novo nome").fill("conta CORRENTE");
  await row.getByRole("button", { name: "Salvar nome" }).click();
  await expect(row.getByRole("alert")).toContainText("Você já tem uma conta com esse nome.");

  await row.getByLabel("Novo nome").fill("Pix");
  await row.getByRole("button", { name: "Salvar nome" }).click();
  await expect(page.getByText("Conta renomeada para Pix.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Pix" })).toContainText("350,00");
  // "Carteira digital" continua no tipo da conta; o nome em negrito é que mudou.
  await expect(page.getByRole("strong").filter({ hasText: /^Pix$/ })).toHaveCount(1);
});

// M2-23: o saldo inicial negativo sai com o sinal de menos, na lista de lançamentos e no Controle.
test("saldo inicial negativo mostra o sinal de menos", async ({ page }) => {
  await page.goto("/lancamentos");
  const entry = page.getByRole("listitem").filter({ hasText: "Saldo inicial da conta" });
  await expect(entry).toContainText("-R$ 500,00");

  await page.goto("/controle");
  const recent = page.getByRole("listitem").filter({ hasText: "Saldo inicial da conta" });
  await expect(recent).toContainText("-R$ 500,00");
});

test("a data do saldo inicial não pode ser depois de hoje", async ({ page }) => {
  await page.goto("/contas");
  await page.getByLabel("Nome da conta").fill("Futuro");
  await page.getByLabel("Saldo inicial (R$)").fill("0");
  await page.getByLabel("Data desse saldo").fill("2099-01-01");
  await page.getByRole("button", { name: "Cadastrar conta" }).click();
  await expect(page.getByText("Não pode ser depois de hoje.")).toBeVisible();
});
