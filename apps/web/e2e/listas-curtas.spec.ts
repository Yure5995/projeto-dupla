import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { dayLabel, previousDay } from "../src/entries/money";

// Listas mais curtas no celular (#353): lançamentos por dia, com as ações numa janela, e categorias com as
// subcategorias recolhidas. Com os dados de exemplo.

test.use({ viewport: { width: 390, height: 844 } });

async function axeProblems(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return result.violations.map((v) => v.id);
}

const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

test("nomes dos dias", () => {
  expect(dayLabel("2026-12-10", "2026-12-21")).toBe("quinta-feira, 10 de dezembro");
  expect(dayLabel("2025-12-10", "2026-12-21")).toBe("quarta-feira, 10 de dezembro de 2025");
  expect(previousDay("2026-03-01")).toBe("2026-02-28");
  expect(previousDay("2026-01-01")).toBe("2025-12-31");
});

test("lançamentos por dia, com as ações pelo teclado", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-11T15:00:00Z"));
  await page.goto("/lancamentos");
  const day = page.getByRole("region", { name: "Ontem" });
  const rent = day.getByRole("button", { name: /Aluguel/ });
  await expect(rent).toContainText("A pagar");
  await expect(page.getByRole("region", { name: "sábado, 5 de dezembro" })).toContainText(
    "Salário",
  );
  // Uma linha por item, sem ações repetidas, e sem o formulário no fim.
  for (const name of ["Editar", "Apagar", "Marcar como pago", "Salvar"])
    await expect(page.getByRole("button", { name })).toHaveCount(0);
  // Medidas com folga, porque a fonte do CI é outra. Antes: 3.500 px com poucos itens.
  const plain = page.getByRole("button", { name: /Salário/ });
  expect((await plain.boundingBox())!.height).toBeLessThan(100);
  expect(await pageHeight(page)).toBeLessThan(1900);
  expect(await axeProblems(page)).toEqual([]);

  await rent.focus();
  await page.keyboard.press("Enter");
  const actions = page.getByRole("dialog", { name: "Aluguel" });
  await expect(actions.getByRole("heading", { name: "Aluguel" })).toBeFocused();
  expect(await axeProblems(page)).toEqual([]);
  await page.keyboard.press("Tab");
  await expect(actions.getByRole("button", { name: "Marcar como pago" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(actions).toHaveCount(0);
  await expect(page.getByText("Pronto, marcado como pago.")).toBeVisible();
  await expect(rent).toBeFocused();
  await expect(rent).not.toContainText("A pagar");

  // Apagar leva o foco ao "Desfazer".
  await rent.click();
  await actions.getByRole("button", { name: "Apagar" }).click();
  await expect(rent).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Desfazer" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rent).toBeVisible();
});

test("categorias começam recolhidas e abrem com as ações", async ({ page }) => {
  await page.goto("/categorias");
  const main = page.getByRole("button", { name: /^Alimentação/ });
  await expect(main).toHaveAttribute("aria-expanded", "false");
  const child = page.getByRole("button", { name: /^Mercado/ });
  await expect(child).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(Editar|Ocultar) / })).toHaveCount(0);
  expect(await pageHeight(page)).toBeLessThan(2500);
  expect(await axeProblems(page)).toEqual([]);

  await main.focus();
  await page.keyboard.press("Enter");
  await expect(main).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("button", { name: "Nova subcategoria em Alimentação" }),
  ).toBeVisible();
  await child.click();
  await page.getByRole("button", { name: "Editar Mercado" }).click();
  await page.getByLabel("Nome", { exact: true }).fill("Feira e mercado");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Feira e mercado salva.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Feira e mercado/ })).toBeVisible();
  expect(await axeProblems(page)).toEqual([]);

  await main.click();
  await expect(page.getByRole("button", { name: /^Feira e mercado/ })).toHaveCount(0);
});
