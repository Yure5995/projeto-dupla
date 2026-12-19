import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Diagnóstico (M2-13, M2-25): objetivo e prazo, renda, gastos fixos, dívidas, revisão e retrato do mês. Com o
// cliente de exemplo, que começa sem conta e some ao recarregar. Dados fictícios.
const key = "rumo.diagnosis.draft.v1";
const answersKey = "rumo.diagnosis.answers.v1";

async function seed(page: Page, values: Record<string, string>) {
  await page.addInitScript((entries) => {
    if (!sessionStorage.getItem("seeded")) {
      for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
      sessionStorage.setItem("seeded", "1");
    }
  }, values);
}

const step = (page: Page, number: number) => page.getByText(`Etapa ${number} de 6`);
const next = (page: Page) => page.getByRole("button", { name: "Continuar" }).click();
const add = (page: Page) => page.getByRole("button", { name: "Adicionar" }).click();
const stored = (page: Page, k: string) => page.evaluate((name) => localStorage.getItem(name), k);
/** O R$ da tela usa espaço que não quebra: o regex aceita qualquer espaço. */
const reais = (value: string) => new RegExp(`R\\$\\s${value.replaceAll(".", "\\.")}`);

async function toIncome(page: Page) {
  await page.goto("/diagnostico");
  await page.getByLabel("Moto").check();
  await next(page);
  await page.getByLabel("Em até um ano").check();
  await next(page);
  await expect(step(page, 3)).toBeVisible();
}

async function monthly(page: Page, amount: string, day: string, name: string, category?: string) {
  await page.getByLabel("Valor por mês (R$)").fill(amount);
  await page.getByLabel("Dia do mês").fill(day);
  await page.getByLabel("Nome (opcional)").fill(name);
  if (category) await page.getByLabel("Categoria").selectOption({ label: category });
}

async function noAxeProblems(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);
}

test("diagnóstico completo: recarrega no meio, conclui e mostra o retrato", async ({ page }) => {
  await toIncome(page);
  await monthly(page, "3.000,00", "5", "Salário", "Salário");
  await add(page);
  await expect(page.getByText("Salário na lista.")).toBeVisible();
  await expect(page.getByLabel("Valor por mês (R$)")).toBeFocused();
  // Sem clicar em Adicionar: "Continuar" não perde o que foi digitado.
  await monthly(page, "500,00", "31", "Extra");
  await next(page);
  await expect(step(page, 4)).toBeVisible();
  await monthly(page, "1.200,50", "10", "Aluguel", "Moradia");
  await add(page);

  await page.reload();
  await expect(step(page, 4)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Aluguel" })).toContainText(
    "todo dia 10 · Moradia",
  );
  await next(page);

  await expect(step(page, 5)).toBeVisible();
  await page.getByLabel("Tipo").selectOption({ label: "Consignado" });
  await page.getByLabel("Parcela por mês (R$)").fill("450,00");
  await page.getByLabel("Parcelas que faltam").fill("30");
  await page.getByLabel("Quanto falta para quitar").fill("10.000,00");
  await page.getByLabel("Juros ao mês").fill("1,8");
  await noAxeProblems(page);
  await add(page);
  await page.getByLabel("Parcela por mês (R$)").fill("100,00");
  await page.getByLabel("Parcelas que faltam").fill("1");
  await next(page);

  await expect(step(page, 6)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Salário" })).toContainText(
    reais("3.000,00"),
  );
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByText("Escolha ou crie a conta antes de concluir.")).toBeVisible();
  await page.getByLabel("Nome da conta").fill("Banco de teste");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByLabel("Em qual conta a renda cai")).toContainText("Banco de teste");
  await noAxeProblems(page);
  await page.getByRole("button", { name: "Concluir" }).dblclick();

  await expect(page.getByText(/^Tempo até a conclusão: /)).toBeVisible();
  const line = (label: string) =>
    page.getByRole("listitem").filter({ hasText: new RegExp(`^${label}`) });
  await expect(page.getByRole("heading", { name: /^Retrato do mês: / })).toBeVisible();
  await expect(line("Entra")).toContainText(reais("3.500,00"));
  await expect(line("Sai")).toContainText(reais("1.200,50"));
  await expect(line("Sobra")).toContainText(reais("2.299,50"));
  await expect(line("Deve")).toContainText(reais("10.000,00"));
  await expect(page.getByText("1 dívida está sem o valor que falta")).toBeVisible();
  await expect(page.getByText(/As parcelas das dívidas somam/)).toContainText(reais("550,00"));
  await noAxeProblems(page);

  // Renda e dívidas não ficam no navegador depois do envio.
  expect(await stored(page, answersKey)).toBeNull();
  expect(await stored(page, key)).not.toContain("Salário");
  await page.reload();
  await expect(page.getByText(/^Tempo até a conclusão: /)).toBeVisible();
});

test("sem renda, gastos nem dívidas também conclui, sem pedir conta", async ({ page }) => {
  await toIncome(page);
  await next(page);
  await expect(step(page, 4)).toBeVisible();
  await next(page);
  await expect(step(page, 5)).toBeVisible();
  await next(page);
  await expect(page.getByText("Nada informado")).toHaveCount(3);
  await expect(page.getByLabel("Nome da conta")).toHaveCount(0);
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByRole("heading", { name: /^Retrato do mês: / })).toBeVisible();
});

test("dívida sem saldo informado não vira zero no retrato", async ({ page }) => {
  await toIncome(page);
  await next(page);
  await expect(step(page, 4)).toBeVisible();
  await next(page);
  await page.getByLabel("Parcela por mês (R$)").fill("100");
  await page.getByLabel("Parcelas que faltam").fill("3");
  await next(page);
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByText("Deve: Não informado")).toBeVisible();
  await expect(page.getByText("1 dívida está sem o valor que falta")).toBeVisible();
});

test("valores errados avisam e nada entra na lista", async ({ page }) => {
  await toIncome(page);
  await monthly(page, "abc", "5", "Salário");
  await add(page);
  await expect(page.getByText(/^Informe um valor em reais/)).toBeVisible();
  await monthly(page, "100", "32", "Salário");
  await next(page);
  await expect(page.getByText("Informe um dia de 1 a 31.")).toBeVisible();
  await expect(step(page, 3)).toBeVisible();

  await monthly(page, "100", "31", "Salário");
  await add(page);
  await page.getByRole("button", { name: /^Tirar Salário/ }).click();
  await expect(page.getByText("Salário saiu da lista.")).toBeVisible();
  await next(page);
  await expect(step(page, 4)).toBeVisible();
  await next(page);
  await page.getByLabel("Parcela por mês (R$)").fill("100");
  await page.getByLabel("Parcelas que faltam").fill("10");
  await page.getByLabel("Juros ao mês").fill("muito");
  await add(page);
  await expect(page.getByText(/^Informe os juros ao mês/)).toBeVisible();
});

const draft = (values: object) =>
  JSON.stringify({ goal: "car", horizon: "soon", startedAt: 1, completedAt: null, ...values });
const answers = (values: object) =>
  JSON.stringify({
    owner: "preview",
    savedAt: Date.now() - 60_000,
    key: "chave-de-teste",
    incomes: [{ amount: 300_000, dayOfMonth: 5, description: "Salário" }],
    fixedExpenses: [],
    debts: [],
    accountId: null,
    ...values,
  });

for (const { name, raw } of [
  { name: "de outra pessoa", raw: answers({ owner: "outra" }) },
  { name: "vencidas", raw: answers({ savedAt: Date.now() - 25 * 60 * 60 * 1000 }) },
  { name: "estragadas", raw: answers({ debts: [{ kind: "agiota" }] }) },
]) {
  test(`respostas ${name} são apagadas e voltam para a renda`, async ({ page }) => {
    await seed(page, { [key]: draft({ step: 5 }), [answersKey]: raw });
    await page.goto("/diagnostico");
    await expect(step(page, 3)).toBeVisible();
    await expect(page.getByLabel("Valor por mês (R$)")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Tirar/ })).toHaveCount(0);
    expect(await stored(page, answersKey)).toBeNull();
  });
}

test("depois de entrar, oferece continuar; sair apaga as respostas", async ({ page }) => {
  await seed(page, { [key]: draft({ step: 5 }), [answersKey]: answers({}) });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByRole("link", { name: "Continuar o diagnóstico" })).toBeVisible();
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByText("Você saiu.")).toBeVisible();
  expect(await stored(page, key)).toBeNull();
  expect(await stored(page, answersKey)).toBeNull();
});

const broken = [
  { name: "texto que não é JSON", raw: "{nada", at: 1 },
  { name: "objetivo desconhecido", raw: draft({ step: 3, goal: "barco" }), at: 1 },
  { name: "etapa 3 sem prazo", raw: draft({ step: 3, goal: "home", horizon: null }), at: 2 },
  { name: "conclusão que nunca foi enviada", raw: draft({ step: 4, completedAt: 2 }), at: 3 },
  { name: "etapa 7 sem envio", raw: draft({ step: 7, completedAt: 2 }), at: 3 },
];

for (const { name, raw, at } of broken) {
  test(`rascunho com ${name} volta para a etapa certa`, async ({ page }) => {
    await seed(page, { [key]: raw });
    await page.goto("/diagnostico");
    await expect(step(page, at)).toBeVisible();
  });
}
