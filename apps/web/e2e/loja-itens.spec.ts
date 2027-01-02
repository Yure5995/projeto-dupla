import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Loja e itens da compra (#441) no lançamento rápido, no detalhe e na edição.

async function open(page: Page) {
  await page.goto("/lancamentos/novo");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  return page.locator("form");
}

/** Do lançamento rápido para a lista, sem recarregar: o dado de exemplo mora na página. */
const toList = (page: Page) => page.getByRole("link", { name: "Ver lançamentos" }).click();

const openPurchase = (page: Page) =>
  page.getByRole("button", { name: "Loja e itens (opcional)" }).click();

const line = (page: Page, n: number) => page.getByRole("group", { name: `Item ${n}`, exact: true });

async function fillItem(page: Page, n: number, name: string, quantity: string, price: string) {
  await line(page, n).getByLabel("Item", { exact: true }).fill(name);
  await line(page, n).getByLabel("Quantidade").fill(quantity);
  await line(page, n).getByLabel("Preço de cada (R$)").fill(price);
}

const axe = async (page: Page) =>
  (
    await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()
  ).violations.map((v) => v.id);

test("anotar loja e itens, ver a soma, abrir no detalhe, editar e tirar", async ({ page }) => {
  const form = await open(page);
  await form.getByLabel("Valor (R$)", { exact: true }).fill("80");
  await form.getByLabel("Descrição (opcional)").fill("Compra da semana");
  await openPurchase(page);
  // O botão tocado some: o foco segue para a loja, e depois para o item novo.
  const store = form.getByLabel("Loja", { exact: true });
  await expect(store).toBeFocused();
  await store.fill("  Mercado   Bom ");
  await fillItem(page, 1, "Arroz 5 kg", "2", "27,90");
  await expect(line(page, 1)).toContainText(/Deu R\$\s55,80/);
  await form.getByRole("button", { name: "Adicionar item" }).click();
  await expect(line(page, 2).getByLabel("Item", { exact: true })).toBeFocused();

  // Item pela metade não salva, e a frase diz qual é.
  await line(page, 2).getByLabel("Item", { exact: true }).fill("Queijo");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toContainText("Confira o item 2");

  await fillItem(page, 2, "Queijo", "0,532", "54,90");
  await expect(form.getByText(/Os itens somam R\$\s85,01, R\$\s5,01 a mais/)).toBeVisible();
  // Linha em branco não atrapalha.
  await form.getByRole("button", { name: "Adicionar item" }).click();
  expect(await axe(page)).toEqual([]);

  // A soma é diferente do valor, e salva do mesmo jeito.
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await expect(form.getByRole("button", { name: "Loja e itens (opcional)" })).toBeVisible();

  await toList(page);
  await page.getByRole("button", { name: "Compra da semana" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Loja: Mercado Bom")).toBeVisible();
  await dialog.getByText(/2 itens · R\$\s85,01/).click();
  await expect(dialog.getByRole("listitem").nth(1)).toContainText(/0,532 × R\$\s54,90/);
  expect(await axe(page)).toEqual([]);

  await dialog.getByRole("button", { name: "Editar" }).click();
  await expect(store).toHaveValue("Mercado Bom");
  await expect(line(page, 2).getByLabel("Quantidade")).toHaveValue("0,532");
  await form.getByRole("button", { name: "Apagar o item 2" }).click();
  await expect(form.getByText(/R\$\s24,20 a menos/)).toBeVisible();
  await form.getByLabel("Valor (R$)", { exact: true }).fill("55,80");
  await expect(form.getByText("igual ao valor do lançamento")).toBeVisible();
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento atualizado.")).toBeVisible();

  await page.getByRole("button", { name: "Compra da semana" }).click();
  await expect(dialog.getByText(/1 item · R\$\s55,80/)).toBeVisible();
  await dialog.getByRole("button", { name: "Editar" }).click();
  await form.getByRole("button", { name: "Tirar loja e itens" }).click();
  await form.getByRole("button", { name: "Salvar" }).click();
  await page.getByRole("button", { name: "Compra da semana" }).click();
  await expect(dialog.getByRole("button", { name: "Editar" })).toBeVisible();
  await expect(dialog.getByText("Loja:")).toHaveCount(0);
  await expect(dialog.locator("details")).toHaveCount(0);
});

test("quem não usa só vê um botão, e na entrada de dinheiro nem isso", async ({ page }) => {
  const form = await open(page);
  await expect(form.getByLabel("Loja", { exact: true })).toHaveCount(0);
  await form.getByLabel("Entrada").check();
  await expect(page.getByRole("button", { name: "Loja e itens (opcional)" })).toHaveCount(0);
  // Trocar de tipo sem querer não apaga o que já estava escrito.
  await form.getByLabel("Gasto").check();
  await openPurchase(page);
  await form.getByLabel("Loja", { exact: true }).fill("Feira");
  await form.getByLabel("Entrada").check();
  await expect(form.getByLabel("Loja", { exact: true })).toHaveCount(0);
  await form.getByLabel("Gasto").check();
  await expect(form.getByLabel("Loja", { exact: true })).toHaveValue("Feira");
});

test("no tema escuro e em 320 px, tudo aparece e nada sai da tela", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 800 });
  const form = await open(page);
  await form.getByLabel("Valor (R$)", { exact: true }).fill("9999999");
  await openPurchase(page);
  await fillItem(page, 1, "Nome de item bem comprido ".repeat(3).trim(), "9999,999", "999999,99");
  // Preço absurdo não derruba a conta da tela.
  await form.getByRole("button", { name: "Adicionar item" }).click();
  await fillItem(page, 2, "Absurdo", "9999", "9999999999");
  expect(await axe(page)).toEqual([]);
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
});
