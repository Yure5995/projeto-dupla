import { expect, test } from "@playwright/test";

// #342: no modo de exemplo a etiqueta do topo aparece. Com a API ligada ela some, e quem confere isso é o
// e2e/api/cadastro-saldo.spec.ts.
test("a etiqueta Dados fictícios aparece no modo de exemplo", async ({ page }) => {
  for (const path of ["/", "/mais"]) {
    await page.goto(path);
    await expect(page.getByRole("banner").getByText("Dados fictícios")).toBeVisible();
  }
});
