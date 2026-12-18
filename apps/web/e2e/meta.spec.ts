import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Tela da meta (M4-10, RF-MET-01 a 04) com os dados de exemplo da web, que fazem a mesma conta do
// motor. O relógio fica parado em 18/12/2026, para o prazo e a previsão serem sempre os mesmos.
// As regras de verdade (prazo, aporte no futuro, outro usuário) têm testes na API (M4-09).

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

async function createGoal(page: Page) {
  await page.getByRole("radio", { name: "Moto" }).check();
  await page.getByLabel("Quanto custa (R$)").fill("20.000,00");
  await page.getByLabel("Quanto já tem guardado para isso (R$)").fill("2.000,00");
  await page.getByLabel("Até quando quer comprar").fill("2027-12");
  await page.getByRole("button", { name: "Criar a meta" }).click();
  await expect(page.getByRole("status")).toHaveText("Meta criada.");
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
  await page.goto("/planejar");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});

test("criar a meta, registrar um aporte e ver o aviso de ritmo", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Sua meta de compra" })).toBeVisible();
  await createGoal(page);

  await expect(page.getByRole("heading", { name: "Meta: Moto" })).toBeVisible();
  await expect(page.getByText("R$ 2.000,00 de R$ 20.000,00")).toBeVisible();
  await expect(page.getByText("Registre o primeiro aporte")).toBeVisible();

  await page.getByLabel("Data").fill("2026-12-01");
  await page.getByLabel("Valor (R$)").fill("1.000,00");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();

  await expect(page.getByRole("status")).toHaveText("Aporte registrado.");
  await expect(page.getByText("R$ 3.000,00 de R$ 20.000,00")).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Quanto da meta você já juntou" }),
  ).toHaveValue("15");
  // 17 mil faltando a mil por mês: passa do prazo de dezembro de 2027 (RF-MET-04).
  await expect(page.getByText("O ritmo está atrasando a meta")).toBeVisible();
  await expect(page.getByText(/chega lá em maio de 2028, 5 meses depois do prazo/)).toBeVisible();
  await expect(page.getByText("01/12/2026")).toBeVisible();
});

test("aporte com valor errado ou data no futuro não é registrado", async ({ page }) => {
  await createGoal(page);
  await page.getByLabel("Valor (R$)").fill("abc");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText(/O valor do aporte não está certo/);

  await page.getByLabel("Valor (R$)").fill("100,00");
  await page.getByLabel("Data").fill("2026-12-19");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Escolha uma data até hoje.");
  await expect(page.getByText("Nenhum aporte ainda.")).toBeVisible();
});

test("mudar o valor da meta, apagar o aporte e apagar a meta", async ({ page }) => {
  await createGoal(page);
  await page.getByLabel("Valor (R$)").fill("1.000,00");
  await page.getByRole("button", { name: "Registrar", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Aporte registrado.");

  await page.getByRole("button", { name: "Mudar a meta" }).click();
  await page.getByLabel("Quanto custa (R$)").fill("5.000,00");
  await page.getByRole("button", { name: "Salvar a meta" }).click();
  await expect(page.getByRole("status")).toHaveText("Meta salva.");
  await expect(page.getByText("R$ 3.000,00 de R$ 5.000,00")).toBeVisible();
  await expect(page.getByText(/dentro do prazo/)).toBeVisible();

  await page.getByRole("button", { name: "Apagar o aporte de R$ 1.000,00 em 18/12/2026" }).click();
  await expect(page.getByRole("status")).toHaveText("Aporte apagado.");
  await expect(page.getByText("Nenhum aporte ainda.")).toBeVisible();
  await expect(page.getByText("R$ 2.000,00 de R$ 5.000,00")).toBeVisible();

  await page.getByRole("button", { name: "Apagar a meta" }).click();
  await page.getByRole("button", { name: "Sim, apagar a meta" }).click();
  await expect(page.getByRole("status")).toHaveText("Meta apagada.");
  await expect(page.getByRole("heading", { name: "Sua meta de compra" })).toBeVisible();
});

test("prazo num mês que já passou não cria a meta", async ({ page }) => {
  await page.getByLabel("Quanto custa (R$)").fill("80.000,00");
  await page.getByLabel("Até quando quer comprar").fill("2026-11");
  await page.getByRole("button", { name: "Criar a meta" }).click();
  await expect(page.getByRole("alert")).toHaveText("O prazo não pode ser num mês que já passou.");
});

for (const scheme of ["light", "dark"] as const) {
  test(`tela com a meta atrasada não tem falha de acessibilidade (tema ${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await createGoal(page);
    await page.getByLabel("Valor (R$)").fill("1.000,00");
    await page.getByRole("button", { name: "Registrar", exact: true }).click();
    await expect(page.getByText("O ritmo está atrasando a meta")).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
  });
}
