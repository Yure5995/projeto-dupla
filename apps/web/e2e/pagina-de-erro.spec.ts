import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Endereço que não existe e erro inesperado (#349): em português, com uma saída clara.
async function expectAccessible(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((item) => item.id)).toEqual([]);
}

for (const path of ["/nao-existe", "/licoes/nao-existe"]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${path} mostra a página não encontrada (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page).toHaveTitle("Página não encontrada · Rumo");
      await expect(
        page.getByRole("heading", { level: 1, name: "Página não encontrada" }),
      ).toBeVisible();
      await expectAccessible(page);
      await page.getByRole("link", { name: "Ir para o Início", exact: true }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Meu mês" })).toBeVisible();
    });
  }
}

test("erro inesperado mostra Tentar de novo, e a tela volta", async ({ page }) => {
  // Quebra a formatação de dinheiro no navegador, para uma tela falhar ao ser desenhada.
  await page.addInitScript(() => {
    const state = window as unknown as { failMoney?: boolean };
    const original = Intl.NumberFormat.prototype.formatToParts;
    Intl.NumberFormat.prototype.formatToParts = function (...args) {
      if (state.failMoney) throw new Error("falha de teste");
      return Reflect.apply(original, this, args);
    };
  });
  await page.goto("/mais");
  // O cartão do Premium também mostra dinheiro: espera ele carregar, para a falha ser só da próxima tela.
  await expect(page.getByRole("button", { name: "Quero o plano normal" })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { failMoney: true }));
  await page.locator('main a[href="/patrimonio"]').click();

  await expect(page.getByRole("heading", { level: 1, name: "Algo deu errado" })).toBeVisible();
  // O painel de erros do Next, que só existe em desenvolvimento, fica fora do <main>.
  await expect(page.getByRole("main").getByText("falha de teste")).toHaveCount(0);
  await expectAccessible(page);

  await page.evaluate(() => Object.assign(window, { failMoney: false }));
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Patrimônio" })).toBeVisible();
});
