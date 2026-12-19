import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Encaminhamento ao parceiro (M4-13, RF-PAR-01 a 03, RNF-SEG-33) com os dados de exemplo da web: pessoa e
// parceiros fictícios, nada sai por e-mail. O Financiamento Teste falha na primeira tentativa. As regras de
// verdade (outro usuário, o que vai no e-mail, não duplicar) têm testes na API (M4-12).

async function axeProblems(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return result.violations.map((v) => ({
    regra: v.id,
    problema: v.help,
    onde: v.nodes.map((node) => node.target.join(" ")),
  }));
}

/** Cria a meta do carro de R$ 50.000,00 e escolhe um caminho. */
async function choose(page: Page, path: RegExp) {
  await page.getByRole("radio", { name: "Carro" }).check();
  await page.getByLabel("Quanto custa (R$)").fill("50.000,00");
  await page.getByLabel("Quanto já tem guardado para isso (R$)").fill("10.000,00");
  await page.getByLabel("Até quando quer comprar").fill("2028-12");
  await page.getByRole("button", { name: "Criar a meta" }).click();
  await page.getByRole("button", { name: path }).click();
  await expect(page.getByRole("heading", { name: "Seu plano escolhido" })).toBeVisible();
}

const consortium = /^Escolher este caminho: Consórcio sem lance/;
const price = /^Escolher este caminho: Financiamento \(parcela fixa/;
const ask = (page: Page) => page.getByRole("button", { name: "Quero falar com um parceiro" });
const plan = (page: Page) =>
  page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "Seu plano escolhido" }) });
const accept = (page: Page) => page.getByRole("checkbox", { name: /^Autorizo o Rumo/ });
const send = (page: Page) => page.getByRole("button", { name: "Autorizar e enviar" });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
  await page.goto("/planejar");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});

test("juntar não tem parceiro para falar", async ({ page }) => {
  await choose(page, /^Escolher este caminho: Juntar/);
  await expect(ask(page)).toHaveCount(0);
});

test("mostra cada dado antes do aceite, com renda e dívidas desmarcadas", async ({ page }) => {
  await choose(page, consortium);
  await ask(page).click();
  const card = plan(page);
  await expect(card.getByText("Ana Souza")).toBeVisible();
  await expect(card.getByText("ana@exemplo.test")).toBeVisible();
  await expect(card.getByText("R$ 50.000,00", { exact: true })).toBeVisible();
  await expect(card.getByRole("checkbox", { name: /Renda média/ })).not.toBeChecked();
  await expect(card.getByRole("checkbox", { name: /Total das dívidas/ })).not.toBeChecked();
  await expect(accept(page)).not.toBeChecked();
  await expect(card.getByText(/já recebeu não é apagado por nós/)).toBeVisible();

  // Sem o aceite, nada é enviado.
  await send(page).click();
  await expect(card.getByRole("alert")).toHaveText("Marque a autorização para enviar.");
  await expect(card.getByText("Estado do pedido:")).toHaveCount(0);
});

test("envia só o marcado, aparece em quem recebeu e dá para revogar", async ({ page }) => {
  await choose(page, consortium);
  await ask(page).click();
  await page.getByRole("checkbox", { name: /Renda média/ }).check();
  await accept(page).check();
  await send(page).click();
  const card = plan(page);
  await expect(card.getByText("Pedido enviado ao parceiro.")).toBeVisible();
  await expect(card.getByText("Estado do pedido: Enviado")).toBeVisible();
  await expect(card.getByText("R$ 4.000,00", { exact: true })).toBeVisible();
  await expect(card.getByText("Total das dívidas")).toHaveCount(0);

  await page.getByRole("link", { name: "Ver quem recebeu meus dados" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Quem recebeu meus dados");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText("Consórcio Teste (fictício)");
  await page.getByRole("button", { name: /^Revogar a autorização de Consórcio/ }).click();
  // O aviso aparece antes de confirmar.
  await expect(page.getByText(/já recebeu não é apagado por nós/)).toBeVisible();
  await page.getByRole("button", { name: "Revogar a autorização", exact: true }).click();
  await expect(page.getByText("Autorização revogada.")).toBeVisible();
  await expect(page.getByText(/^Autorização encerrada em 18\/12\/2026/)).toBeVisible();
  // O registro fica, com o que foi enviado.
  await expect(page.getByText("Dados enviados")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Revogar/ })).toHaveCount(0);
});

test("falha no envio não diz enviado, e tentar de novo usa o mesmo pedido", async ({ page }) => {
  await choose(page, price);
  await ask(page).click();
  await accept(page).check();
  await send(page).click();
  const card = plan(page);
  await expect(card.getByRole("alert")).toContainText("Não conseguimos confirmar o envio");
  await expect(card.getByText("Estado do pedido: Falhou")).toBeVisible();
  await expect(card.getByText("Pedido enviado ao parceiro.")).toHaveCount(0);

  await page.getByRole("button", { name: "Tentar de novo", exact: true }).click();
  await expect(card.getByText("Estado do pedido: Enviado")).toBeVisible();
  await expect(card.getByRole("alert")).toHaveCount(0);
  await page.getByRole("link", { name: "Ver quem recebeu meus dados" }).click();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
});

test("revogar no plano deixa pedir de novo, com um aceite novo", async ({ page }) => {
  await choose(page, consortium);
  await ask(page).click();
  await accept(page).check();
  await send(page).click();
  await page.getByRole("button", { name: /^Revogar a autorização de/ }).click();
  await page.getByRole("button", { name: "Revogar a autorização", exact: true }).click();
  await expect(plan(page).getByText("Autorização revogada.")).toBeVisible();
  await ask(page).click();
  await expect(accept(page)).not.toBeChecked();
});

test("mudar o valor da meta depois do aceite pede para conferir de novo", async ({ page }) => {
  await choose(page, consortium);
  await ask(page).click();
  await accept(page).check();
  await page.getByRole("button", { name: "Mudar a meta" }).click();
  await page.getByLabel("Quanto custa (R$)").fill("60.000,00");
  await page.getByRole("button", { name: /^Salvar/ }).click();
  await expect(plan(page).getByText("R$ 60.000,00", { exact: true })).toBeVisible();
  await expect(accept(page)).not.toBeChecked();
});

for (const scheme of ["light", "dark"] as const) {
  test(`encaminhamento não tem falha de acessibilidade (tema ${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await choose(page, price);
    await ask(page).click();
    expect(await axeProblems(page)).toEqual([]);
    await accept(page).check();
    await send(page).click();
    await expect(page.getByText("Estado do pedido: Falhou")).toBeVisible();
    await page.getByRole("button", { name: /^Revogar a autorização de/ }).click();
    expect(await axeProblems(page)).toEqual([]);
    await page.getByRole("link", { name: "Ver quem recebeu meus dados" }).click();
    await expect(page.getByText("Estado do pedido: Falhou")).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
  });
}
