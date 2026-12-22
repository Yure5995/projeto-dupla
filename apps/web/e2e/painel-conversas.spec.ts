import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Amostra de conversas da IA no painel (M7-09, RF-ADM-05), com os dados de exemplo. A máscara e a auditoria de
// verdade estão nos testes da API (conversation-sample.test.ts).

async function openSample(page: Page) {
  await page.goto("/painel");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números do e-mail").fill("000000");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Código de 6 números do app autenticador").fill("123456");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Menu do painel" })
    .getByRole("link", { name: "Conversas da IA" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Conversas da IA" })).toBeVisible();
}

const conversations = (page: Page) => page.getByRole("heading", { level: 2, name: /^Conversa \d/ });

test("só sorteia quando a pessoa pede, e um erro não apaga o que já estava na tela", async ({
  page,
}) => {
  await openSample(page);
  await expect(page.getByText("Cada sorteio fica registrado")).toBeVisible();
  await expect(conversations(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Sortear conversas" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("2 conversas sorteadas")).toBeVisible();
  await expect(conversations(page)).toHaveCount(2);
  await expect(page.getByText("[nome], você tem [valor] somando as suas contas.")).toBeVisible();
  await expect(page.getByText("Consultou: orçamento, saldos.")).toBeVisible();
  await expect(page.getByText("Não consultou os números da pessoa.")).toBeVisible();

  const again = page.getByRole("button", { name: "Sortear outras" });
  await again.click();
  await expect(page.getByText("Não deu para falar com o servidor")).toBeVisible();
  await expect(conversations(page)).toHaveCount(2);
  await again.click();
  await expect(page.getByText("Não deu para falar com o servidor")).toHaveCount(0);
  await expect(conversations(page)).toHaveCount(2);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`a amostra cabe em 320 px e passa no axe (${colorScheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ colorScheme });
    await openSample(page);
    await page.getByRole("button", { name: "Sortear conversas" }).click();
    await expect(conversations(page)).toHaveCount(2);
    // Fonte larga, como a de alguns celulares e a do CI.
    await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans' !important; }" });
    const outside = await page
      .locator("main > :not(nav), main > :not(nav) *")
      .evaluateAll((all) =>
        all
          .filter((e) => e.getBoundingClientRect().right > innerWidth)
          .map((e) => `${e.tagName} ${e.textContent.slice(0, 40)}`),
      );
    expect(outside).toEqual([]);
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(" "))])).toEqual([]);
  });
}
