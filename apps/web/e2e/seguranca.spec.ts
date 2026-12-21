import { expect, test, type Page } from "@playwright/test";

// Segurança (M2-19, RF-CON-03, RNF-SEG-18 e 19), com os dados de exemplo (mock):
// aparelhos conectados, sair de um ou de todos, trocar o e-mail com os dois códigos e cancelar.

async function open(page: Page) {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Aparelhos conectados e troca de e-mail" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Segurança" })).toBeVisible();
  await expect(page.getByText("Carregando…")).toHaveCount(0);
}

const devices = (page: Page) =>
  page.getByRole("article").filter({ hasText: "Aparelhos conectados" }).getByRole("listitem");

// A Next também tem um role="alert" (o aviso de troca de página): o erro é procurado dentro do cartão.
const emailAlert = (page: Page) =>
  page.getByRole("article").filter({ hasText: "Trocar o e-mail" }).getByRole("alert");

test("lista os aparelhos e sai de um deles", async ({ page }) => {
  await open(page);
  await expect(devices(page)).toHaveCount(3);
  await expect(devices(page).filter({ hasText: "Este aparelho" })).toContainText("Chrome no Mac");

  await page.getByRole("button", { name: "Sair: Safari no iPhone" }).click();

  await expect(page.getByRole("status")).toHaveText("Pronto: Safari no iPhone saiu da sua conta.");
  await expect(devices(page)).toHaveCount(2);
  await expect(page.getByText("Safari no iPhone", { exact: true })).toHaveCount(0);
});

test("sair deste aparelho leva para entrar de novo", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Sair deste aparelho" }).click();

  await expect(page.getByRole("status")).toHaveText("Você saiu deste aparelho.");
  await expect(page.getByRole("link", { name: "Entrar de novo" })).toHaveAttribute(
    "href",
    "/entrar",
  );
});

test("sair de todos pede confirmação", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
  await expect(page.getByText("Você vai sair de todos os aparelhos, este também")).toBeVisible();

  // Desistir não tira ninguém.
  await page.getByRole("button", { name: "Não sair" }).click();
  await expect(devices(page)).toHaveCount(3);

  await page.getByRole("button", { name: "Sair de todos os aparelhos" }).click();
  await page.getByRole("button", { name: "Sim, sair de todos" }).click();

  await expect(page.getByRole("status")).toHaveText("Você saiu de todos os aparelhos.");
  await expect(page.getByRole("link", { name: "Entrar de novo" })).toBeVisible();
});

test("troca o e-mail com os dois códigos e cancela a troca marcada", async ({ page }) => {
  await open(page);

  // O mesmo e-mail da conta não vale.
  await page.getByLabel("E-mail novo").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Enviar os códigos" }).click();
  await expect(emailAlert(page)).toHaveText("Esse já é o e-mail da sua conta.");

  await page.getByLabel("E-mail novo").fill("ana.nova@exemplo.com");
  await page.getByRole("button", { name: "Enviar os códigos" }).click();
  await expect(page.getByRole("status")).toContainText("outro para ana.nova@exemplo.com");
  await expect(
    page.getByText("Troca para ana.nova@exemplo.com esperando os códigos."),
  ).toBeVisible();

  // Código errado: continua na mesma tela.
  await page.getByLabel("Código do e-mail atual").fill("123456");
  await page.getByLabel("Código do e-mail novo").fill("000000");
  await page.getByRole("button", { name: "Confirmar a troca" }).click();
  await expect(emailAlert(page)).toHaveText("Código errado. Confira e tente de novo.");

  await page.getByLabel("Código do e-mail atual").fill("000000");
  await page.getByRole("button", { name: "Confirmar a troca" }).click();
  await expect(page.getByRole("status")).toHaveText("Troca confirmada.");
  await expect(page.getByText(/^Troca para ana\.nova@exemplo\.com marcada para \d/)).toBeVisible();

  await page.getByRole("button", { name: "Cancelar a troca" }).click();
  await expect(page.getByRole("status")).toHaveText("Troca de e-mail cancelada.");
  await expect(page.getByLabel("E-mail novo")).toBeVisible();
});

test("código vencido volta para pedir códigos novos", async ({ page }) => {
  await open(page);
  await page.getByLabel("E-mail novo").fill("ana.nova@exemplo.com");
  await page.getByRole("button", { name: "Enviar os códigos" }).click();

  await page.getByLabel("Código do e-mail atual").fill("999999");
  await page.getByLabel("Código do e-mail novo").fill("000000");
  await page.getByRole("button", { name: "Confirmar a troca" }).click();

  await expect(emailAlert(page)).toHaveText("Esse código venceu. Peça um novo.");
  await expect(page.getByLabel("E-mail novo")).toHaveValue("ana.nova@exemplo.com");
});
