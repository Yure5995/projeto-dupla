import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("atalhos do Controle quebram em telas estreitas e levam às telas corretas", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/controle");
  const shortcuts = page.getByRole("list", { name: "Atalhos do Controle" });
  const links = shortcuts.getByRole("link");
  const destinations = [
    "/contas",
    "/lancamentos",
    "/orcamento",
    "/cartoes",
    "/categorias",
    "/fluxo-de-caixa",
    "/recorrentes",
    "/relatorios",
  ];
  await expect(links).toHaveCount(destinations.length);
  const first = (await links.first().boundingBox())!;
  const last = (await links.last().boundingBox())!;
  const group = (await shortcuts.boundingBox())!;
  const cards = (await page.locator("main > .grid").boundingBox())!;
  expect(last.y).toBeGreaterThan(first.y);
  expect(cards.y - group.y - group.height).toBeGreaterThanOrEqual(24);
  for (const [index, destination] of destinations.entries()) {
    await expect(links.nth(index)).toHaveAttribute("href", destination);
    await links.nth(index).click();
    await expect(page).toHaveURL(destination, { timeout: 30_000 });
    await page.goto("/controle");
  }
});

test("temas persistem e o modo sistema acompanha a preferência do navegador", async ({ page }) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/mais");
  const picker = page.getByRole("combobox", { name: "Tema" });
  const root = page.locator("html");
  await expect(picker).toHaveValue("system");
  const dark = await root.evaluate((html) => getComputedStyle(html).backgroundColor);

  for (const theme of ["light", "dark"]) {
    await picker.selectOption(theme);
    await expect(root).toHaveCSS("color-scheme", theme);
    await page.getByRole("link", { name: "Controle", exact: true }).click();
    await expect(page).toHaveURL("/controle");
    await page.getByRole("link", { name: "Mais", exact: true }).click();
    await expect(page).toHaveURL("/mais");
    await expect(picker).toHaveValue(theme);
    await page.reload();
    await expect(picker).toHaveValue(theme);
    await expect(root).toHaveAttribute("data-theme", theme);
    await page.goto("/controle");
    const result = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    expect(
      result.violations.flatMap((violation) => violation.nodes.map((node) => node.target)),
    ).toEqual([]);
    await page.goto("/mais");
  }

  await picker.selectOption("system");
  await page.reload();
  await expect(picker).toHaveValue("system");
  await expect(root).toHaveCSS("background-color", dark);
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).not.toHaveCSS("background-color", dark);
});

test("o seletor de tema espera a tela ficar pronta, para a escolha não se perder", async ({
  page,
}) => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/.*\.js/, async (route) => {
    await slow;
    await route.continue();
  });
  await page.goto("/mais", { waitUntil: "commit" });
  const picker = page.getByRole("combobox", { name: "Tema" });
  await expect(picker).toBeDisabled();

  release();
  await expect(picker).toBeEnabled();
  await picker.selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(picker).toHaveValue("dark");
});
