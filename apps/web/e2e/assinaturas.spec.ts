import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Assinaturas (M3-27, RF-ASS-01) na tela de contas recorrentes, com os dados de exemplo da web: o
// Streaming de R$ 39,90 todo dia 20 já vem marcado. O relógio fica parado em 18/12/2026. As regras de
// verdade têm testes na API e no motor.

const card = (page: Page) =>
  page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Suas assinaturas" }) });
const items = (page: Page) => card(page).getByRole("list", { name: "Suas assinaturas" });
const total = (page: Page, label: "Por mês" | "Por ano") =>
  card(page).locator("dl > div").filter({ hasText: label });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
  await page.goto("/recorrentes");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});

test("mostra as assinaturas com o total por mês e por ano", async ({ page }) => {
  await expect(items(page).getByRole("listitem")).toHaveCount(1);
  await expect(items(page)).toContainText("Streaming");
  await expect(total(page, "Por mês")).toContainText("39,90");
  await expect(total(page, "Por ano")).toContainText("478,80");
  await expect(card(page)).toContainText("Conta de 18/12/2026 a 17/12/2027");
});

test("marcar e desmarcar um gasto da lista muda o total", async ({ page }) => {
  await page.getByRole("button", { name: "Marcar Internet como assinatura" }).click();
  await expect(page.getByRole("status")).toHaveText("Internet agora é uma assinatura.");
  await expect(items(page).getByRole("listitem")).toHaveCount(2);
  await expect(total(page, "Por mês")).toContainText("139,80");
  await expect(total(page, "Por ano")).toContainText("1.677,60");

  await page.getByRole("button", { name: "Desmarcar Streaming como assinatura" }).click();
  await expect(page.getByRole("status")).toHaveText("Streaming não é mais uma assinatura.");
  await expect(items(page).getByRole("listitem")).toHaveCount(1);
  await expect(total(page, "Por mês")).toContainText("99,90");
  await expect(
    page.getByRole("button", { name: "Marcar Streaming como assinatura" }),
  ).toBeVisible();
});

test("entrada não tem o botão de assinatura", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Ver e editar Salário" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Salário como assinatura/ })).toHaveCount(0);
});

test("cadastrar já marcando como assinatura", async ({ page }) => {
  const box = page.getByLabel("É uma assinatura (streaming, academia, aplicativo)");
  await page.getByRole("radio", { name: "Entrada" }).check();
  await expect(box).toHaveCount(0);
  await page.getByRole("radio", { name: "Gasto" }).check();

  await page.getByLabel("Valor (R$)").fill("120,00");
  await page.getByLabel("Nome (opcional)").fill("Academia");
  await page.getByLabel("Primeira data").fill("2026-12-28");
  await box.check();
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByRole("status")).toHaveText("Academia cadastrada.");
  await expect(items(page)).toContainText("Academia");
  await expect(total(page, "Por mês")).toContainText("159,90");
});

test("sem assinaturas, explica como marcar", async ({ page }) => {
  await page.getByRole("button", { name: "Desmarcar Streaming como assinatura" }).click();
  await expect(card(page)).toContainText("Nenhuma assinatura ainda.");
  await expect(total(page, "Por ano")).toContainText("0,00");
});

test("a tela com as assinaturas não tem falha de acessibilidade", async ({ page }) => {
  const violations = (
    await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()
  ).violations.map((v) => v.id);
  expect(violations).toEqual([]);
});
