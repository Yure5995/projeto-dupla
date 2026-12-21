import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Calendário e Dívidas (#345). As duas telas só falam com a API, então aqui as respostas dela são inventadas.
const item = (id: string, description: string, dueOn: string, status: string, extra = {}) => ({
  id,
  kind: "expense",
  amount: 12_345,
  description,
  dueOn,
  status,
  paidOn: null,
  version: 1,
  ...extra,
});

async function fakeCalendar(page: Page) {
  // O mês inicial vem do relógio do servidor: as contas aparecem no primeiro mês pedido, seja qual for.
  let first: string | null = null;
  await page.route("**/api/v1/calendar?*", (route) => {
    const month = new URL(route.request().url()).searchParams.get("month");
    first ??= month;
    const items =
      month === first
        ? [
            item("1", "Conta de água", "2026-12-05", "overdue"),
            item("2", "Internet", "2026-12-28", "pending"),
            item("3", "Salário", "2026-12-01", "paid", { kind: "income", paidOn: "2026-12-01" }),
          ]
        : [];
    return route.fulfill({ json: { items, nextCursor: null } });
  });
  await page.route("**/api/v1/calendar/*/settle", (route) => route.fulfill({ json: {} }));
}

const debt = (id: string, description: string, monthlyRate: number) => ({
  id,
  kind: "personal_loan",
  description,
  monthlyPayment: 50_000,
  remainingInstallments: 10,
  monthlyRate,
  estimatedMonthlyInterest: 9_900,
  incomeShare: 1_250,
});

async function fakeDebts(page: Page) {
  await page.route("**/api/v1/debts", (route) =>
    route.fulfill({
      json: {
        debts: [debt("a", "Empréstimo do carro", 199), debt("b", "Cartão antigo", 1_290)],
        monthlyIncome: 400_000,
        totalMonthlyPayment: 100_000,
        totalIncomeShare: 2_500,
        mostExpensiveKnownDebtId: "b",
      },
    }),
  );
}

async function check(page: Page) {
  for (const button of await page.getByRole("main").getByRole("button").all())
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // Só o conteúdo, sem o menu. Fonte larga, como a de alguns celulares e a do CI.
  await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans' !important; }" });
  const outside = await page
    .locator("main > :not(nav), main > :not(nav) *")
    .evaluateAll((all) =>
      all.filter((e) => e.getBoundingClientRect().right > innerWidth).map((e) => e.textContent),
    );
  expect(outside).toEqual([]);
  const result = await new AxeBuilder({ page }).include("main").analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);
}

for (const theme of ["light", "dark"]) {
  test.describe(`tema ${theme}`, () => {
    test.beforeEach(async ({ page, context, baseURL }) => {
      await context.addCookies([{ name: "rumo_theme", value: theme, url: baseURL! }]);
      await page.setViewportSize({ width: 320, height: 800 });
    });

    test("Calendário separa as atrasadas, marca como paga e troca de mês", async ({ page }) => {
      await fakeCalendar(page);
      await page.goto("/calendario");
      const overdue = page.getByRole("region", { name: "Atrasadas" });
      await expect(overdue.getByRole("listitem")).toHaveCount(1);
      await expect(overdue).toContainText("Conta de água");
      await expect(page.getByRole("region", { name: "A vencer" })).toContainText("Internet");
      await check(page);

      await overdue.getByRole("button", { name: "Marcar como paga: Conta de água" }).click();
      await expect(page.getByText("Conta atualizada.")).toBeVisible();
      await expect(overdue).toHaveCount(0);
      await expect(page.getByRole("region", { name: "Pagas e recebidas" })).toContainText(
        "Conta de água",
      );

      await page.getByRole("button", { name: "Mês anterior" }).click();
      await expect(page.getByText("Nenhuma conta vence nesse mês.")).toBeVisible();
    });

    test("Dívidas mostra cartões com o peso na renda", async ({ page }) => {
      await fakeDebts(page);
      await page.goto("/dividas");
      await expect(
        page.getByRole("progressbar", { name: "Peso de todas as parcelas na renda" }),
      ).toHaveAttribute("aria-valuetext", "25%");
      const expensive = page.getByRole("listitem").filter({ hasText: "Cartão antigo" });
      await expect(expensive).toContainText("Maior taxa mensal conhecida");
      await expect(
        expensive.getByRole("progressbar", { name: "Peso de Cartão antigo na renda" }),
      ).toBeVisible();
      await check(page);
    });
  });
}

test("com a API fora do ar, Tentar novamente tem o tamanho certo e funciona", async ({ page }) => {
  for (const [path, api] of [
    ["/dividas", "**/api/v1/debts"],
    ["/calendario", "**/api/v1/calendar?*"],
  ] as const) {
    await page.route(api, (route) => route.abort());
    await page.goto(path);
    const retry = page.getByRole("button", { name: "Tentar novamente" });
    await expect(retry).toBeVisible();
    await check(page);
    await page.unroute(api);
    await (path === "/dividas" ? fakeDebts(page) : fakeCalendar(page));
    await retry.click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  }
});
