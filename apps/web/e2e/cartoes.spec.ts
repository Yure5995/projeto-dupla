import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { httpCardsClient, type CardView } from "../src/cards/client";

// Cartões (#351 e #352), com os dados de exemplo: arquivar com confirmação, desfazer, ver os arquivados e
// a compra com categoria, na tela do cartão e no lançamento rápido.

async function addCard(page: Page, name: string) {
  await page.getByLabel("Nome do cartão").fill(name);
  await page.getByLabel("Limite em reais").fill("1.500,00");
  await page.getByLabel("Dia do fechamento").fill("5");
  await page.getByLabel("Dia do vencimento").fill("12");
  await page.getByRole("button", { name: "Cadastrar cartão" }).click();
  await expect(page.getByText(`Cartão ${name} cadastrado.`)).toBeVisible();
}

async function axeProblems(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return result.violations.map((v) => v.id);
}

test("arquivar pede confirmação, dá para desfazer e para reativar depois", async ({ page }) => {
  await page.goto("/cartoes");
  await addCard(page, "Azul");
  const row = page.getByRole("listitem").filter({ hasText: "Azul" });
  const archive = page.getByRole("button", { name: "Arquivar Azul" });

  // O primeiro toque só pergunta; cancelar devolve o foco ao botão.
  await archive.click();
  const question = page.getByRole("group", { name: "Arquivar Azul?" });
  await expect(question.getByRole("button", { name: "Cancelar" })).toBeFocused();
  expect(await axeProblems(page)).toEqual([]);
  await question.getByRole("button", { name: "Cancelar" }).click();
  await expect(question).toHaveCount(0);
  await expect(archive).toBeFocused();
  await expect(row).toBeVisible();

  await archive.click();
  await question.getByRole("button", { name: "Sim, arquivar" }).click();
  await expect(page.getByText("Cartão Azul arquivado.")).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("Cartão Azul de volta.")).toBeVisible();
  await expect(row).toBeVisible();

  await archive.click();
  await question.getByRole("button", { name: "Sim, arquivar" }).click();
  await page.getByLabel("Mostrar arquivados (1)").check();
  await expect(row).toContainText("Arquivado");
  // Cartão arquivado mostra as faturas, mas não recebe compra.
  await row.getByRole("button", { name: "Ver faturas" }).click();
  await expect(page.getByRole("heading", { name: "Faturas do Azul" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lançar compra" })).toHaveCount(0);
  await page.getByRole("button", { name: "Desarquivar Azul" }).click();
  await expect(page.getByLabel(/Mostrar arquivados/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Lançar compra" })).toBeVisible();
});

test("lançar compra no cartão pelo +, com categoria", async ({ page }) => {
  await page.goto("/cartoes");
  await addCard(page, "Azul");
  await addCard(page, "Verde");
  // Pela navegação, sem recarregar: o cartão de exemplo mora na página.
  await page.getByRole("link", { name: /Lançamento rápido/ }).click();
  await page.getByRole("button", { name: "Compra no cartão" }).click();
  await page.getByRole("combobox", { name: /^Cartão/ }).selectOption({ label: "Verde" });
  await page.getByLabel("Valor total em reais").fill("89,90");
  await page.getByLabel("Categoria").selectOption({ label: "Mercado" });
  await page.getByLabel("Descrição (opcional)").fill("Compra do mês");
  expect(await axeProblems(page)).toEqual([]);
  await page.getByRole("button", { name: "Lançar compra" }).click();
  await expect(page.getByText("Compra lançada nas faturas.")).toBeVisible();
  await expect(page.getByLabel("Categoria")).toHaveValue("");
});

test("sem cartão, o lançamento rápido leva ao cadastro", async ({ page }) => {
  await page.goto("/lancamentos/novo");
  await page.getByRole("button", { name: "Compra no cartão" }).click();
  await page.getByRole("link", { name: "Cadastrar cartão" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cartões" })).toBeVisible();
});

test("com a API, a compra manda a categoria e desarquivar manda archived: false", async () => {
  const sent: { url: string; method: string; body: unknown }[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), method: init!.method!, body: JSON.parse(String(init!.body)) });
    return Response.json({});
  };
  try {
    const card = { id: "c1", version: 3 } as CardView;
    const purchase = { amount: 8990, date: "2026-12-21", installments: 1, categoryId: "cat1" };
    await httpCardsClient.purchase(card, purchase);
    await httpCardsClient.setArchived(card, false);
    expect(sent).toEqual([
      { url: "/api/v1/cards/c1/purchases", method: "POST", body: purchase },
      { url: "/api/v1/cards/c1", method: "PATCH", body: { version: 3, archived: false } },
    ]);
  } finally {
    globalThis.fetch = original;
  }
});
