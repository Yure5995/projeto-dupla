import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Tags (M3-19, RF-LAN-09) e divisão em várias categorias (M3-22, RF-LAN-10) na tela de lançamentos.

async function open(page: Page) {
  await page.goto("/lancamentos/novo");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  return page.locator("form");
}

/** Do lançamento rápido para a lista, sem recarregar: o dado de exemplo mora na página. */
const toList = (page: Page) => page.getByRole("link", { name: "Ver lançamentos" }).click();

const item = (page: Page, name: string) =>
  page.getByRole("listitem").filter({ hasText: name }).first();

test("criar uma tag no lançamento, filtrar por ela e tirar", async ({ page }) => {
  const form = await open(page);
  await form.getByLabel("Valor (R$)").fill("80");
  await form.getByLabel("Descrição (opcional)").fill("Pedágio");
  const tag = form.getByLabel("Tags (opcional)");
  await tag.fill("viagem praia");
  await tag.press("Enter");
  await expect(form.getByRole("button", { name: "Tirar a tag viagem praia" })).toBeVisible();
  // Tag que já existe, com outra caixa, e sem apertar "Adicionar tag": vale ao salvar.
  await tag.fill("CASA");
  await form.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await toList(page);
  await expect(item(page, "Pedágio")).toContainText("Tags: casa, viagem praia");

  const filter = page.getByLabel("Mostrar só a tag");
  await filter.selectOption({ label: "viagem praia" });
  await expect(item(page, "Pedágio")).toBeVisible();
  await expect(page.getByText("Aluguel")).toHaveCount(0);

  // Tirar a tag do filtro mostra o mês inteiro de novo, em vez de sumir com o lançamento.
  await page.getByRole("button", { name: "Pedágio" }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  await form.getByRole("button", { name: "Tirar a tag viagem praia" }).click();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento atualizado.")).toBeVisible();
  await expect(filter).toHaveValue("");
  await expect(item(page, "Pedágio")).toContainText("Tags: casa");
  await expect(item(page, "Pedágio")).not.toContainText("viagem praia");
  await expect(item(page, "Aluguel")).toBeVisible();
});

test("dividir em duas categorias, conferir a soma e voltar para uma só", async ({ page }) => {
  const form = await open(page);
  await form.getByLabel("Valor (R$)").fill("100");
  await form.getByLabel("Descrição (opcional)").fill("Compra grande");
  await form.getByLabel("Categoria").selectOption({ label: "Mercado" });
  await form.getByRole("button", { name: "Dividir em várias categorias" }).click();

  const first = form.getByRole("group", { name: "Parte 1" });
  const second = form.getByRole("group", { name: "Parte 2" });
  await expect(first.getByLabel("Categoria")).toHaveValue("cat-mercado");
  await first.getByLabel("Valor (R$)").fill("79,90");
  await expect(form.getByText(/Falta dividir R\$\s20,10\./)).toBeVisible();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Escolha a categoria e o valor de cada parte.");

  await second.getByLabel("Valor (R$)").fill("30");
  await second.getByLabel("Categoria").selectOption({ label: "Mercado" });
  await expect(form.getByText(/A divisão passou R\$\s9,90/)).toBeVisible();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toContainText("A mesma categoria apareceu duas vezes");

  await second.getByLabel("Categoria").selectOption({ label: "Moradia" });
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toContainText("A soma das categorias");
  await second.getByLabel("Valor (R$)").fill("20,10");
  await expect(form.getByText("A divisão fecha com o valor do lançamento.")).toBeVisible();

  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);

  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await toList(page);
  await expect(item(page, "Compra grande")).toContainText(
    /Mercado R\$\s79,90 \+ Moradia R\$\s20,10/,
  );

  await page.getByRole("button", { name: "Compra grande" }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  await expect(second.getByLabel("Valor (R$)")).toHaveValue("20,10");
  await form.getByRole("button", { name: "Usar uma categoria só" }).click();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento atualizado.")).toBeVisible();
  await expect(item(page, "Compra grande")).not.toContainText("Moradia");
});

test("a parte nova já vem com o que falta, e a tela cabe em 320 px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const form = await open(page);
  await form.getByLabel("Valor (R$)").fill("50");
  await form.getByRole("button", { name: "Dividir em várias categorias" }).click();
  await form.getByRole("group", { name: "Parte 1" }).getByLabel("Valor (R$)").fill("10");
  await form.getByRole("group", { name: "Parte 2" }).getByLabel("Valor (R$)").fill("15");
  await form.getByRole("button", { name: "Adicionar categoria" }).click();
  const third = form.getByRole("group", { name: "Parte 3" });
  await expect(third.getByLabel("Valor (R$)")).toHaveValue("25,00");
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
  await third.getByRole("button", { name: "Apagar a parte 3" }).click();
  await expect(third).toHaveCount(0);
});
