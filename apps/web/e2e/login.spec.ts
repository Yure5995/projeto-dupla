import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Login de ponta a ponta (M0-13, RNF-QUA-04): pedir o código, digitar, aceitar os termos e entrar.
// Roda com o mock do contrato (docs/CONTRATO-LOGIN.md, seção 7): o código é 000000 e um e-mail que começa
// com "novo" simula uma conta nova. O fluxo com a API de verdade está nos testes da API (auth.test.ts).

test("conta nova: código, CPF, aceite dos termos e entrar", async ({ page }) => {
  await page.goto("/entrar");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await page.getByLabel("E-mail").fill("novo.teste@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Enviamos um código para novo.teste@exemplo.com. Ele vale por 10 minutos.",
  );

  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Falta só informar o CPF e aceitar os termos para criar a conta.",
  );

  await expect(page.getByText("Usamos seu CPF para manter uma conta por pessoa.")).toBeVisible();
  await page.getByLabel("CPF", { exact: true }).fill("529.982.247-25");
  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByRole("button", { name: "Criar minha conta" }).click();

  await expect(page.getByText("Você entrou como novo.teste@exemplo.com.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
});

test("CPF errado ou recusado: explica, continua na tela e dá para corrigir", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("novo.cpf@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();

  const cpf = page.getByLabel("CPF", { exact: true });
  const create = page.getByRole("button", { name: "Criar minha conta" });
  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();

  await cpf.fill("529.982.247-24");
  await create.click();
  await expect(page.getByText("Confira os números do CPF.")).toBeVisible();

  // CPF fictício que o mock recusa. A mensagem não conta se ele já tem conta.
  await cpf.fill("123.456.789-09");
  await create.click();
  await expect(page.getByText("Não deu para criar a conta com esses dados.")).toBeVisible();

  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);

  await cpf.fill("52998224725");
  await create.click();
  await expect(page.getByText("Você entrou como novo.cpf@exemplo.com.")).toBeVisible();
});

test("o CPF digitado não fica guardado no navegador", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("novo.guardado@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();

  const stored = () =>
    page.evaluate(() =>
      [sessionStorage, localStorage]
        .flatMap((storage) => Object.values({ ...storage }))
        .join(" ")
        .replace(/[.-]/g, ""),
    );

  // Recusado e aceito: nos dois casos o número só existe no campo da tela.
  await page.getByLabel("CPF", { exact: true }).fill("123.456.789-09");
  await page.getByRole("button", { name: "Criar minha conta" }).click();
  await expect(page.getByText("Não deu para criar a conta com esses dados.")).toBeVisible();
  expect(await stored()).not.toContain("12345678909");

  await page.getByLabel("CPF", { exact: true }).fill("529.982.247-25");
  await page.getByRole("button", { name: "Criar minha conta" }).click();
  await expect(page.getByText("Você entrou como novo.guardado@exemplo.com.")).toBeVisible();
  expect(await stored()).not.toContain("52998224725");
});

test("quem já tem conta entra só com o código", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Lembrar este dispositivo").check();
  await page.getByRole("button", { name: "Receber código" }).click();

  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();

  await expect(page.getByText("Você entrou como ana@exemplo.com.")).toBeVisible();
  await expect(
    page.getByText("Este dispositivo vai continuar conectado por até 30 dias de uso."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar minha conta" })).toHaveCount(0);
});

test("código errado não entra e explica o que fazer", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();

  await page.getByLabel("Código de 6 números").fill("123456");
  await page.getByRole("button", { name: "Confirmar código" }).click();

  // O Next também tem um "alert" vazio (o aviso de troca de página); o do login é o que tem texto.
  await expect(page.getByRole("alert").filter({ hasText: "Código errado" })).toHaveText(
    "Código errado. Confira e tente de novo.",
  );
  await expect(page.getByText("Você entrou como")).toHaveCount(0);
});
