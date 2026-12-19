import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Painel interno (M7-04, RF-ADM-01 e RNF-SEG-40) com o mock da web: código do e-mail e do app autenticador
// 000000, código de cadastro TESTE-CADASTRO. As regras de verdade (papel, segundo fator, máscara e auditoria)
// têm testes na API (apps/api/test/admin.test.ts).

async function semFalhaDeAcessibilidade(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((v) => ({ regra: v.id, onde: v.nodes.map((n) => n.target) })),
  ).toEqual([]);
}

async function entrarComEmail(page: Page, email: string) {
  await page.goto("/painel");
  await expect(page.getByRole("heading", { level: 1, name: "Painel interno" })).toBeVisible();
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  await expect(page.getByRole("status")).toHaveText(
    `Enviamos um código para ${email}. Ele vale por 10 minutos.`,
  );
  await page.getByLabel("Código de 6 números do e-mail").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
}

test("o painel fica fora do menu de 5 abas do app", async ({ page }) => {
  await page.goto("/painel");
  await expect(page.getByRole("heading", { level: 1, name: "Painel interno" })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Lançamento rápido" })).toHaveCount(0);
});

test("primeiro acesso: cadastra o app autenticador e mostra o e-mail só quando pede", async ({
  page,
}) => {
  await entrarComEmail(page, "novo@exemplo.com");

  await page.getByLabel("Código de cadastro").fill("ERRADO");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.locator("#admin-error")).toHaveText("Código de cadastro errado ou vencido.");
  await page.getByLabel("Código de cadastro").fill("TESTE-CADASTRO");
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(
    page.getByRole("img", { name: "QR code para cadastrar o Rumo no app autenticador" }),
  ).toBeVisible();
  await expect(page.getByText("JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP")).toBeVisible();
  await semFalhaDeAcessibilidade(page);

  await page.getByLabel("Código do app autenticador").fill("000000");
  await page.getByRole("button", { name: "Confirmar e entrar" }).click();

  await expect(page.getByRole("status")).toHaveText("Você entrou no painel.");
  const menu = page.getByRole("navigation", { name: "Menu do painel" });
  await expect(menu.getByRole("link", { name: "Visão geral" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("n***@exemplo.com")).toBeVisible();
  await expect(page.getByText("novo@exemplo.com")).toHaveCount(0);
  await semFalhaDeAcessibilidade(page);

  await page.getByRole("button", { name: "Mostrar o e-mail completo" }).click();
  await expect(page.getByText("novo@exemplo.com")).toBeVisible();
  await expect(
    page.getByText("Fica registrado na auditoria que você viu este dado."),
  ).toBeVisible();

  await menu.getByRole("button", { name: "Sair do painel" }).click();
  await expect(page.getByRole("status")).toHaveText("Você saiu do painel.");
  await expect(page.getByLabel("E-mail")).toBeVisible();
});

test("quem já cadastrou digita o código do app autenticador", async ({ page }) => {
  await entrarComEmail(page, "ana@exemplo.com");
  await expect(
    page.getByRole("heading", { level: 2, name: "Código do app autenticador" }),
  ).toBeVisible();

  await page.getByLabel("Código do app autenticador").fill("123456");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.locator("#admin-error")).toHaveText("Código errado. Confira e tente de novo.");

  await page.getByLabel("Código do app autenticador").fill("000000");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("a***@exemplo.com")).toBeVisible();
});
