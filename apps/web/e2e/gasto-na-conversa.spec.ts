import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Cartão de confirmação do gasto na conversa (M5-08, RF-IA-02, RNF-SEG-28), com as respostas de exemplo da
// web. A proposta e a confirmação de verdade têm testes na API (ai-entry-proposals.test.ts).

const card = (page: Page) => page.getByRole("region", { name: "Conferir o gasto" });

async function tell(page: Page, message: string) {
  await page.goto("/assistente");
  const field = page.getByRole("textbox", { name: "Sua mensagem" });
  await field.fill(message);
  await field.press("Enter");
  await expect(card(page).getByLabel("Valor (R$)")).toBeVisible();
}

test("a pessoa escolhe a conta, corrige o valor, confirma e o gasto aparece nos lançamentos", async ({
  page,
}) => {
  await tell(page, "gastei 40 no mercado");
  await expect(card(page).getByText(/Nada foi salvo ainda/)).toBeVisible();
  await expect(card(page).getByLabel("Valor (R$)")).toHaveValue("40,00");
  await expect(card(page).getByLabel(/^Categoria/)).toHaveValue("cat-mercado");
  await expect(card(page).getByLabel(/^Conta/)).toHaveValue("");

  // A IA não soube a conta: sem escolher, não salva.
  await card(page).getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(card(page).getByRole("alert")).toHaveText("Escolha a conta.");

  await card(page)
    .getByLabel(/^Conta/)
    .selectOption({ label: "Conta corrente" });
  await card(page).getByLabel("Valor (R$)").fill("45,90");
  await card(page)
    .getByLabel(/^Categoria/)
    .selectOption({ label: "Transporte" });
  await card(page).getByRole("button", { name: "Confirmar gasto" }).press("Enter");

  await expect(page.getByText(/Gasto de R\$\s45,90 em \d{2}\/\d{2}\/\d{4} salvo\./)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await page.getByRole("link", { name: "Ver lançamentos" }).click();
  await expect(page).toHaveURL(/\/lancamentos$/);
  await expect(page.getByText(/45,90/).first()).toBeVisible();
});

test("descartar não salva nada e leva o foco para o aviso", async ({ page }) => {
  await tell(page, "gastei 33 na conta corrente");
  await card(page).getByRole("button", { name: "Descartar" }).press("Enter");
  const notice = page.getByText("Gasto descartado. Nada foi salvo.");
  await expect(notice).toBeVisible();
  await expect(notice.locator("..")).toBeFocused();
  await page.getByRole("link", { name: "Controle" }).click();
  await page.locator('main a[href="/lancamentos"]').first().click();
  await expect(page.getByText(/182,40/).first()).toBeVisible();
  await expect(page.getByText(/33,00/)).toHaveCount(0);
});

test("ao reabrir a conversa o cartão não volta, para não salvar duas vezes", async ({ page }) => {
  await tell(page, "gastei 40 na conta corrente");
  await card(page).getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByText(/salvo\./)).toBeVisible();
  await page.getByRole("button", { name: "Nova conversa" }).click();
  await page.getByText("Conversas guardadas (1)").click();
  await page.getByRole("listitem").getByRole("button").first().click();
  await expect(page.getByText(/O cartão deste gasto não está mais aberto/)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`o cartão cabe em 320 px e passa no axe (${colorScheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ colorScheme });
    await tell(page, "gastei 40 no mercado");
    // Só o conteúdo, sem o menu de baixo. Fonte larga, como a de alguns celulares e a do CI.
    await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans' !important; }" });
    const outside = await page
      .locator("main > :not(nav), main > :not(nav) *")
      .evaluateAll((all) =>
        all
          .filter((e) => e.getBoundingClientRect().right > innerWidth)
          .map((e) => `${e.tagName} ${e.textContent.slice(0, 40)}`),
      );
    expect(outside).toEqual([]);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(" "))])).toEqual(
      [],
    );
  });
}
