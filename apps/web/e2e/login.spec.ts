import { expect, test } from "@playwright/test";

// Login de ponta a ponta (M0-13, RNF-QUA-04): pedir o código, digitar, aceitar os termos e entrar.
// Roda com o mock do contrato (docs/CONTRATO-LOGIN.md, seção 7): o código é 000000 e um e-mail que começa
// com "novo" simula uma conta nova. O fluxo com a API de verdade está nos testes da API (auth.test.ts).

test("conta nova: código, aceite dos termos e entrar", async ({ page }) => {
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
    "Falta só aceitar os termos para criar a conta.",
  );

  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByRole("button", { name: "Criar minha conta" }).click();

  await expect(page.getByText("Você entrou como novo.teste@exemplo.com.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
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

test("ler os termos e voltar mantém o cadastro na etapa do aceite", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("novo.volta@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();

  const create = page.getByRole("button", { name: "Criar minha conta" });
  for (const name of ["Termos de uso", "Política de privacidade", "Que dados guardamos"]) {
    await page.locator(".consent-links").getByRole("link", { name }).click();
    await page.getByRole("link", { name: "Voltar ao cadastro" }).first().click();
    await expect(create).toBeVisible();
  }

  // Pelo botão de voltar do navegador e recarregando a página também.
  await page.locator(".consent-links").getByRole("link", { name: "Termos de uso" }).click();
  await expect(page).toHaveURL(/\/termos$/);
  await page.goBack();
  await expect(create).toBeVisible();
  await page.reload();
  await expect(create).toBeVisible();

  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await create.click();
  await expect(page.getByText("Você entrou como novo.volta@exemplo.com.")).toBeVisible();

  // Depois de entrar, nada do cadastro fica guardado e os termos não oferecem a volta.
  expect(await page.evaluate(() => sessionStorage.getItem("rumo.login.v1"))).toBeNull();
  await page.goto("/termos");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Voltar ao cadastro" })).toHaveCount(0);
});

test("usar outro e-mail apaga a etapa guardada", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.reload();
  await expect(page.getByLabel("Código de 6 números")).toBeVisible();

  await page.getByRole("button", { name: "Usar outro e-mail" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Receber código" })).toBeVisible();
});
