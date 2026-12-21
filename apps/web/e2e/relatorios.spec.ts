import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { httpReportsClient } from "../src/reports/client";

// Relatórios do mês (M3-25, RF-REL-01 a 04 e 06) com os dados de exemplo da web, calculados pelo motor.
// O relógio fica parado em 18/12/2026, para os valores do mock serem sempre os mesmos. As regras dos
// filtros de verdade têm testes na API (M3-24).

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
});

const card = (page: Page, title: string) =>
  page.locator("article", { has: page.getByRole("heading", { name: title }) });

test("a aba Controle leva para os relatórios", async ({ page }) => {
  await page.goto("/controle");
  await page.getByRole("link", { name: "Ver os relatórios do mês" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Relatórios" })).toBeVisible();
});

test("mostra os quatro relatórios e filtra pelo cartão", async ({ page }) => {
  await page.goto("/relatorios");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  const byCategory = card(page, "Gastos por categoria");

  await expect(byCategory).toContainText("3.285,00");
  await expect(byCategory.getByRole("img", { name: /^Moradia: R\$\s1\.600,00/ })).toBeVisible();
  await expect(byCategory.getByText("Sem categoria")).toBeVisible();
  await expect(card(page, "Maiores gastos do mês").getByRole("listitem").first()).toContainText(
    "Aluguel",
  );
  await expect(
    card(page, "Este mês e a média").getByRole("row", { name: /Alimentação/ }),
  ).toContainText("320,00");
  await expect(
    card(page, "Entradas e saídas nos últimos 12 meses").getByRole("img", {
      name: /^Entradas e saídas de janeiro de 2026 a dezembro de 2026/,
    }),
  ).toBeVisible();

  await page.getByLabel("Cartão").selectOption({ label: "Cartão Roxo" });
  await expect(page.getByText("1 filtro aplicado.")).toBeVisible();
  await expect(byCategory).toContainText("1.430,00");
  await expect(byCategory.getByText("Moradia")).toHaveCount(0);

  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(byCategory).toContainText("3.285,00");
});

test("troca de mês e não passa do mês de hoje", async ({ page }) => {
  await page.goto("/relatorios");
  const next = page.getByRole("button", { name: "Próximo mês" });
  await expect(next).toBeDisabled();
  await page.getByRole("button", { name: "Mês anterior" }).click();
  await expect(page.getByRole("navigation", { name: "novembro de 2026" })).toBeVisible();
  await expect(card(page, "Gastos por categoria")).toContainText("2.460,00");
  await expect(next).toBeEnabled();
});

test("com a API, os filtros trazem conta e cartão arquivados", async () => {
  const asked: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const old = { id: "a", name: "Antiga", archived: true };
    return Response.json({ items: /\/(accounts|cards)/.test(url) ? [old] : [] });
  };
  try {
    const result = await httpReportsClient.options();
    expect(result.ok && result.value.accounts).toEqual([
      { id: "a", name: "Antiga", archived: true },
    ]);
    expect(result.ok && result.value.cards).toEqual([{ id: "a", name: "Antiga", archived: true }]);
  } finally {
    globalThis.fetch = original;
  }
  expect(asked).toContain("/api/v1/accounts?includeArchived=true");
  expect(asked).toContain("/api/v1/cards?includeArchived=true");
});

test("os filtros marcam o que está arquivado", async ({ page }) => {
  await page.goto("/relatorios");
  await page.getByLabel("Conta").selectOption({ label: "Conta antiga (arquivada)" });
  await expect(page.getByText("1 filtro aplicado.")).toBeVisible();
  await page.getByLabel("Cartão").selectOption({ label: "Cartão antigo (arquivado)" });
  await expect(page.getByText(/2 filtros aplicados\./)).toBeVisible();
});

test("o gráfico de 12 meses separa as saídas por listras, sem vermelho", async ({ page }) => {
  await page.goto("/relatorios");
  const chart = card(page, "Entradas e saídas nos últimos 12 meses");
  await expect(chart.getByRole("img")).toBeVisible();
  const paint = await chart.locator("svg").evaluate((svg) => {
    // As cores do tema, lidas do jeito que o navegador as calcula.
    const color = (name: string) => {
      const probe = document.body.appendChild(document.createElement("span"));
      probe.style.color = `var(${name})`;
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const [income, expense] = [...svg.querySelectorAll("g:first-of-type > rect")];
    const stripe = svg.querySelector("pattern rect");
    return {
      income: getComputedStyle(income!).fill,
      expense: getComputedStyle(expense!).fill,
      stripe: stripe ? getComputedStyle(stripe).fill : null,
      green: color("--green"),
      ink: color("--ink"),
    };
  });
  expect(paint.income).toBe(paint.green);
  expect(paint.expense).toMatch(/^url\(/);
  expect(paint.stripe).toBe(paint.ink);
});

test("no celular, as tabelas que rolam para o lado funcionam pelo teclado", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/relatorios");
  await page.getByText("Ver os números mês a mês").click();
  for (const name of ["Tabela mês a mês", "Tabela do mês e a média"]) {
    const region = page.getByRole("region", { name });
    await region.focus();
    await expect(region).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  }
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);
});
