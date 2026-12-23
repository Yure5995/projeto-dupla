import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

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

  await page.getByLabel("CPF", { exact: true }).fill("529.982.247-25");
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

// Cadastro com CPF e aceite, depois de um tempo lendo os termos. O relógio da página é o do teste.
async function readTermsFor(page: Page, email: string, time: string) {
  await page.clock.install();
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByText("você tem até 24 horas")).toBeVisible();
  await page.getByLabel("CPF", { exact: true }).fill("529.982.247-25");
  await page.locator(".consent-links").getByRole("link", { name: "Termos de uso" }).click();
  await expect(page).toHaveURL(/\/termos$/);
  await page.clock.fastForward(time);
}

test("ler os termos por horas não perde o cadastro (RNF-ACE-05)", async ({ page }) => {
  await readTermsFor(page, "novo.devagar@exemplo.com", "23:00:00");
  await page.goBack();
  await page.reload();
  await page.getByLabel("CPF", { exact: true }).fill("529.982.247-25");
  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByRole("button", { name: "Criar minha conta" }).click();
  await expect(page.getByText("Você entrou como novo.devagar@exemplo.com.")).toBeVisible();
});

test("depois de 24 horas o cadastro recomeça do e-mail", async ({ page }) => {
  await readTermsFor(page, "novo.atrasado@exemplo.com", "24:01:00");
  await page.goBack();
  await expect(page.getByRole("button", { name: "Receber código" })).toBeVisible();
});

test("cadastro vencido com a tela aberta: explica e deixa pedir outro código", async ({ page }) => {
  await readTermsFor(page, "novo.parado@exemplo.com", "00:01:00");
  await page.goBack();
  await page.getByLabel("CPF", { exact: true }).fill("529.982.247-25");
  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.clock.fastForward("24:00:00");
  await page.getByRole("button", { name: "Criar minha conta" }).click();
  await expect(page.getByText("Este cadastro não vale mais.")).toBeVisible();
  await page.getByRole("button", { name: "Pedir novo código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByRole("button", { name: "Criar minha conta" })).toBeVisible();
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

test("corrigir o e-mail espera até 10 s; o mesmo e-mail continua com 60 s", async ({ page }) => {
  await page.clock.install();
  await page.goto("/entrar");
  const email = page.getByLabel("E-mail");
  const request = page.getByRole("button", { name: "Receber código" });
  await email.fill("errado@exemplo.com");
  await request.click();
  await expect(page.getByRole("button", { name: /Pedir novo código em \d+ s/ })).toBeDisabled();
  await page.getByRole("button", { name: "Usar outro e-mail" }).click();

  // E-mail diferente: conta no máximo 10 s.
  await email.fill("certo@exemplo.com");
  await expect(
    page.getByRole("button", { name: /^Tente de novo em ([1-9]|10) s$/ }),
  ).toBeDisabled();
  await page.clock.runFor(11_000);
  await expect(request).toBeEnabled();

  // O mesmo e-mail, mesmo com outra caixa: segue a espera de antes.
  await email.fill("Errado@exemplo.com");
  await expect(page.getByRole("button", { name: /^Tente de novo em [2-5]\d s$/ })).toBeDisabled();

  await email.fill("certo@exemplo.com");
  await request.click();
  await expect(page.getByText("Enviamos um código para certo@exemplo.com.")).toBeVisible();

  // Voltar ao primeiro não zera a espera dele; passados os 60 s, libera.
  await page.getByRole("button", { name: "Usar outro e-mail" }).click();
  await email.fill("errado@exemplo.com");
  await expect(page.getByRole("button", { name: /^Tente de novo em [2-5]\d s$/ })).toBeDisabled();
  await page.clock.runFor(60_000);
  await expect(request).toBeEnabled();
});

test("com o JavaScript atrasado, o envio espera e o e-mail continua no campo", async ({ page }) => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/.*\.js/, async (route) => {
    await slow;
    await route.continue();
  });
  const posts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/entrar") posts.push(r.url());
  });
  await page.goto("/entrar", { waitUntil: "commit" });
  const email = page.getByLabel("E-mail");
  const request = page.getByRole("button", { name: "Receber código" });
  await email.fill("ana@exemplo.com");
  await expect(request).toBeDisabled();
  await email.press("Enter");
  await expect(email).toHaveValue("ana@exemplo.com");

  release();
  await expect(request).toBeEnabled();
  await expect(email).toHaveValue("ana@exemplo.com");
  await request.click();
  await expect(page.getByText("Enviamos um código para ana@exemplo.com.")).toBeVisible();
  expect(posts).toEqual([]);
});

test("login e cartões não aceitam envio antes de a tela ficar pronta", async ({ browser }) => {
  // Sem JavaScript, a página é só o HTML do servidor.
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const path of ["/entrar", "/cartoes"]) {
    await page.goto(path);
    const open = page.locator('form[method="post"] button[type="submit"]:not([disabled])');
    await expect(open, path).toHaveCount(0);
  }
  await context.close();
});
