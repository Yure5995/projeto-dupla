import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Página de ajuda (#412): abre sem login, funciona pelo teclado e não leva a lugar que não existe.
for (const colorScheme of ["light", "dark"] as const) {
  test(`as respostas abertas não têm falha de acessibilidade (${colorScheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/ajuda");
    await expect(page.getByRole("heading", { level: 1, name: "Ajuda" })).toBeVisible();
    const questions = page.locator("main details");
    const total = await questions.count();
    expect(total).toBeGreaterThan(5);
    for (let i = 0; i < total; i++) await questions.nth(i).locator("summary").click();
    await expect(page.locator("main details[open]")).toHaveCount(total);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((item) => item.id)).toEqual([]);
  });
}

test("a pergunta abre e fecha pelo teclado", async ({ page }) => {
  await page.goto("/ajuda");
  const question = page.locator("summary", { hasText: "O código não chegou" });
  const answer = page.getByText("Confira se o e-mail está certo");
  await expect(answer).toBeHidden();
  await question.focus();
  await page.keyboard.press("Enter");
  await expect(answer).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Ir para a tela de entrar" })).toBeFocused();
  await question.focus();
  await page.keyboard.press("Space");
  await expect(answer).toBeHidden();
});

test("os links das respostas abrem telas que existem", async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.goto("/ajuda");
  const links = await page
    .locator("main details a")
    .evaluateAll((items) => items.map((item) => item.getAttribute("href")!));
  expect(links.length).toBeGreaterThan(4);
  for (const href of new Set(links)) {
    expect((await request.get(href)).status(), href).toBe(200);
  }
});

test("mostra o aviso de segurança e nenhum contato que não funciona", async ({ page }) => {
  await page.goto("/ajuda");
  await expect(page.getByText("Nunca envie a ninguém uma senha")).toBeVisible();
  await expect(page.getByText("O nosso e-mail de contato ainda não está pronto.")).toBeVisible();
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
});

test("cabe numa tela estreita, sem rolar para o lado", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/ajuda");
  const main = page.getByRole("main");
  expect(await main.evaluate((item) => item.scrollWidth - item.clientWidth)).toBeLessThanOrEqual(0);
});

test("a ajuda abre a partir de Mais e do login, sem perder o código pedido", async ({ page }) => {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Ver as dúvidas mais comuns" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ajuda" })).toBeVisible();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ajuda@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await expect(page.getByLabel("Código de 6 números")).toBeVisible();
  await page.getByRole("link", { name: "Precisa de ajuda para entrar?" }).click();
  await page.locator("summary", { hasText: "O código não chegou" }).click();
  await page.getByRole("link", { name: "Ir para a tela de entrar" }).click();
  await expect(page.getByLabel("Código de 6 números")).toBeVisible();
});
