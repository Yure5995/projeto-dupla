import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Possíveis assinaturas (M3-28, RF-ASS-02) com os dados de exemplo da web: a Academia Forma, de R$ 89,90,
// veio 3 vezes nos extratos e ainda não é conta recorrente. O relógio fica parado em 18/12/2026, então a
// última cobrança foi em 05/12/2026 e a próxima é 05/01/2027. A detecção de verdade tem testes na API e
// no motor.

const card = (page: Page, title: string) =>
  page.getByRole("article").filter({ has: page.getByRole("heading", { name: title }) });
const subscriptions = (page: Page) =>
  card(page, "Suas assinaturas").getByRole("list", { name: "Suas assinaturas" });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
});

test.describe("na tela de contas recorrentes", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/recorrentes");
    await expect(page.getByText("Carregando…")).toHaveCount(0);
  });

  test("pergunta se é uma assinatura, com o valor e quantas vezes veio", async ({ page }) => {
    const suggestions = card(page, "Possíveis assinaturas");
    await expect(suggestions).toContainText("Academia Forma é uma assinatura?");
    await expect(suggestions).toContainText("Todo mês");
    await expect(suggestions).toContainText("89,90");
    await expect(suggestions).toContainText("Cobrada 3 vezes, a última em 05/12/2026");
    await expect(suggestions).toContainText("a partir de 05/01/2027");

    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  });

  test("sim: entra em Suas assinaturas e para de perguntar", async ({ page }) => {
    await page.getByRole("button", { name: "Sim, Academia Forma é uma assinatura" }).click();
    await expect(page.getByRole("status")).toHaveText("Academia Forma agora é uma assinatura.");
    await expect(card(page, "Possíveis assinaturas")).toHaveCount(0);
    await expect(subscriptions(page).getByRole("listitem")).toHaveCount(2);
    await expect(subscriptions(page)).toContainText("Academia Forma");
    await expect(
      card(page, "Suas assinaturas").locator("dl > div").filter({ hasText: "Por mês" }),
    ).toContainText("129,80");
    await expect(page.getByRole("button", { name: "Ver e editar Academia Forma" })).toBeVisible();
  });

  test("não: para de perguntar e nada muda nas assinaturas", async ({ page }) => {
    await page.getByRole("button", { name: "Não, Academia Forma não é uma assinatura" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "Combinado, não vamos perguntar de novo sobre Academia Forma.",
    );
    await expect(card(page, "Possíveis assinaturas")).toHaveCount(0);
    await expect(subscriptions(page).getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Ver e editar Academia Forma" })).toHaveCount(0);
  });
});

test("depois de importar, avisa e leva para a pergunta", async ({ page }) => {
  await page.goto("/importar");
  await page.getByLabel("Arquivo do extrato").setInputFiles({
    name: "extrato.ofx",
    mimeType: "text/plain",
    buffer: Buffer.from("OFXHEADER:100\n<OFX></OFX>"),
  });
  await page.getByRole("button", { name: "Ver a prévia" }).click();
  await page.getByRole("button", { name: /^Importar \d+ lançamentos$/ }).click();
  await expect(
    page.getByText("Encontramos 1 gasto que se repete e pode ser uma assinatura."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Responder em Contas recorrentes" }).click();
  await expect(page).toHaveURL(/\/recorrentes$/);
  await expect(page.getByRole("heading", { name: "Possíveis assinaturas" })).toBeVisible();
});
