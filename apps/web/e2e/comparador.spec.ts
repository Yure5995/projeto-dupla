import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Tela do comparador (M4-05, RF-CMP-01 a 09) com os dados de exemplo da web: a sobra de R$ 1.400,00
// por mês e os parceiros de teste do M4-11, pela mesma conta do motor que a API faz. O relógio fica
// parado em 18/12/2026. As regras de verdade (outro usuário, premissa impossível, plano trocado) têm
// testes na API (M4-03 e M4-04).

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

/** Carro de R$ 50.000,00 com R$ 10.000,00 guardados. */
async function createGoal(page: Page) {
  await page.getByRole("radio", { name: "Carro" }).check();
  await page.getByLabel("Quanto custa (R$)").fill("50.000,00");
  await page.getByLabel("Quanto já tem guardado para isso (R$)").fill("10.000,00");
  await page.getByLabel("Até quando quer comprar").fill("2028-12");
  await page.getByRole("button", { name: "Criar a meta" }).click();
  await expect(page.getByRole("status")).toHaveText("Meta criada.");
  await expect(page.getByRole("heading", { name: "Compare os caminhos" })).toBeVisible();
}

/** O cartão de um caminho, pelo título. */
const option = (page: Page, title: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: title, exact: true }) });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
  await page.goto("/planejar");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});

test("sem meta, o comparador pede para criar a meta", async ({ page }) => {
  await expect(page.getByText("Crie a meta acima para comparar os caminhos.")).toBeVisible();
});

test("os caminhos aparecem do menor custo para o maior, com o cabe e a comissão", async ({
  page,
}) => {
  await createGoal(page);

  await expect(page.getByText("Isto é uma simulação")).toBeVisible();
  await expect(page.getByText(/Não é uma oferta de crédito/)).toBeVisible();
  const surplus = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "Sobra por mês para a meta" }) });
  await expect(surplus.getByText("R$ 1.400,00", { exact: true })).toBeVisible();

  // RF-CMP-01 e 04: os 3 caminhos, do menor custo total para o maior.
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([
    "Juntar e comprar à vista",
    "Consórcio sem lance",
    "Financiamento (parcela que cai, SAC)",
    "Financiamento (parcela fixa, Price)",
  ]);

  // RF-CMP-02 e 03: números de cada caminho e se cabem na sobra.
  const savings = option(page, "Juntar e comprar à vista");
  await expect(savings.getByText("Cabe no seu mês", { exact: true })).toBeVisible();
  await expect(savings.getByText(/Em 26 meses \(fevereiro de 2029\)/)).toBeVisible();
  await expect(savings.getByText("Neste caminho o Rumo não recebe nada.")).toBeVisible();

  const sac = option(page, "Financiamento (parcela que cai, SAC)");
  await expect(sac.getByText("Não cabe no seu mês", { exact: true })).toBeVisible();
  await expect(sac.getByText("Faltam R$ 117,06 por mês para a maior parcela caber.")).toBeVisible();

  // RF-CMP-05: a comissão de cada parceiro.
  const consortium = option(page, "Consórcio sem lance");
  await expect(consortium.getByText("Por sorteio, em qualquer mês do prazo")).toBeVisible();
  await expect(consortium.getByText("o Rumo recebe R$ 500,00 (1,00% da carta)")).toBeVisible();

  // RF-CMP-06: as premissas à vista.
  await consortium.getByText("Premissas da conta").click();
  await expect(consortium.getByText("Taxa de administração (do plano todo)")).toBeVisible();
  await expect(consortium.getByText("15,00%")).toBeVisible();
});

test("mudar o prazo e simular um lance refaz a conta na hora", async ({ page }) => {
  await createGoal(page);

  await page.getByLabel("Prazo do consórcio e do financiamento (meses)").fill("24");
  await page.getByRole("button", { name: "Recalcular" }).click();
  await expect(page.getByText("Caminhos recalculados.")).toBeVisible();
  const consortium = option(page, "Consórcio sem lance");
  await expect(consortium.getByText("Não cabe no seu mês", { exact: true })).toBeVisible();
  await expect(consortium.getByText("Faltam R$ 1.037,50 por mês")).toBeVisible();

  await page.getByRole("button", { name: "Voltar ao padrão" }).click();
  await expect(
    option(page, "Consórcio sem lance").getByText("Cabe no seu mês", { exact: true }),
  ).toBeVisible();

  await page.getByLabel("Mês em que quer ser contemplado").fill("6");
  await page.getByLabel("Lance com dinheiro seu (R$)").fill("5.000,00");
  // Zero com ponto vale como os outros valores (#338).
  await page.getByLabel("Lance embutido, tirado da carta (R$)").fill("0.00");
  await page.getByRole("button", { name: "Recalcular" }).click();
  const bid = option(page, "Consórcio com lance");
  await expect(bid.getByText("No mês 6, se o lance for o vencedor")).toBeVisible();

  await page.getByLabel("Rendimento de juntar (% ao mês)").fill("5");
  await page.getByRole("button", { name: "Recalcular" }).click();
  await expect(page.getByText(/O rendimento precisa ficar entre 0 e 3% ao mês/)).toBeVisible();
});

test("escolher um caminho salva o plano com a versão do motor", async ({ page }) => {
  await createGoal(page);

  await page
    .getByRole("button", {
      name: "Escolher este caminho: Financiamento (parcela fixa, Price), com Financiamento Teste (fictício)",
    })
    .click();
  await expect(page.getByText("Plano escolhido.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Seu plano escolhido" })).toBeVisible();
  await expect(page.getByText(/Calculado pela versão .+ do motor/)).toBeVisible();
  const price = option(page, "Financiamento (parcela fixa, Price)");
  await expect(price.getByText("Seu plano", { exact: true })).toBeVisible();
  await expect(price.getByRole("button", { name: /^Escolher/ })).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`comparador com os caminhos não tem falha de acessibilidade (tema ${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await createGoal(page);
    await expect(page.getByRole("heading", { level: 3 }).first()).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
  });
}
