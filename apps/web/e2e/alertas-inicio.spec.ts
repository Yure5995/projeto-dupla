import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Alertas do Início (#344) com os dados de exemplo, que trazem um grave e dois avisos.
test("alerta grave e aviso se distinguem sem depender da cor e levam aonde resolver", async ({
  page,
}) => {
  await page.goto("/");
  const alerts = page.getByRole("region", { name: "Alertas" });
  await expect(alerts.getByRole("listitem")).toHaveCount(3);

  const danger = alerts.getByRole("listitem").filter({ hasText: "Transporte passou do limite" });
  await expect(danger.getByRole("alert")).toContainText("Urgente:");
  const warning = alerts.getByRole("listitem").filter({ hasText: "Mercado já usou 85%" });
  await expect(warning).toContainText("Atenção:");
  await expect(warning.getByRole("alert")).toHaveCount(0);

  const look = (item: typeof danger) =>
    item.evaluate((li) => ({
      background: getComputedStyle(li).backgroundColor,
      icon: li.querySelector("svg path")?.getAttribute("d"),
    }));
  const [a, b] = [await look(danger), await look(warning)];
  expect(a.background).not.toBe(b.background);
  expect(a.icon).not.toBe(b.icon);

  await danger.getByRole("link", { name: "Ver orçamento" }).click();
  await expect(page).toHaveURL(/\/orcamento$/);
});

test("conta fora do normal aparece como aviso e leva aos lançamentos (RF-IDE-19)", async ({
  page,
}) => {
  await page.goto("/");
  const bill = page
    .getByRole("region", { name: "Alertas" })
    .getByRole("listitem")
    .filter({ hasText: "Conta de luz veio 45% acima do normal" });
  await expect(bill).toContainText("Atenção:");
  await bill.getByRole("link", { name: "Ver lançamentos" }).click();
  await expect(page).toHaveURL(/\/lancamentos$/);
});

for (const theme of ["light", "dark"]) {
  test(`alertas sem violação do axe no tema ${theme}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "rumo_theme", value: theme, url: baseURL! }]);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Alertas" }).getByRole("alert")).toBeVisible();
    // Sem filtro de regras: `aria-allowed-role` é boa prática e fica fora das regras WCAG A e AA.
    const result = await new AxeBuilder({ page })
      .include('section[aria-label="Alertas"]')
      .analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
}
