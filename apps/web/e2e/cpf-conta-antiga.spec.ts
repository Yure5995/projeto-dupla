import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { opensWithoutCpf } from "../src/auth/cpf-gate-paths";

// Quem criou a conta antes do M2-24 informa o CPF no próximo acesso. No mock, um e-mail que começa
// com "antigo" simula essa conta. As regras da API estão em cpf-existing.test.ts. CPFs fictícios.

async function enterOldAccount(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("antigo.teste@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page.getByText("Você entrou como antigo.teste@exemplo.com.")).toBeVisible();
}

const gate = (page: Page) => page.getByRole("heading", { level: 1, name: "Falta o seu CPF" });

test("conta antiga informa o CPF e segue para a tela que abriu", async ({ page }) => {
  await enterOldAccount(page);
  await page.getByRole("link", { name: "Controle" }).click();
  await expect(gate(page)).toBeVisible();

  const cpf = page.getByLabel("CPF", { exact: true });
  const save = page.getByRole("button", { name: "Salvar e continuar" });
  await cpf.fill("529.982.247-24");
  await save.click();
  await expect(page.getByText("Confira os números do CPF.")).toBeVisible();

  await cpf.fill("123.456.789-09");
  await save.click();
  await expect(page.getByText("Não deu para salvar com esses dados.")).toBeVisible();

  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);

  await cpf.fill("529.982.247-25");
  await save.click();
  await expect(page.getByText("CPF salvo.")).toBeVisible();
  await expect(gate(page)).toHaveCount(0);

  // Não pergunta de novo, nem ao recarregar.
  await page.goto("/controle");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(gate(page)).toHaveCount(0);
});

test("sem informar o CPF dá para chegar em Mais, ler os documentos e sair", async ({ page }) => {
  await enterOldAccount(page);
  await page.goto("/lancamentos");
  await expect(gate(page)).toBeVisible();

  await page.getByRole("link", { name: "Sair da conta ou ver seus dados" }).click();
  await expect(page).toHaveURL(/\/mais$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Mais");
  await page.getByRole("link", { name: "Que dados guardamos" }).click();
  await expect(page).toHaveURL(/\/meus-dados$/);
  await expect(gate(page)).toHaveCount(0);

  await enterOldAccount(page);
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByLabel("E-mail")).toBeVisible();
});

test("sair, exportar, apagar, revogar e segurança abrem sem o CPF; o resto espera", () => {
  for (const path of [
    "/entrar",
    "/mais",
    "/direitos",
    "/seguranca",
    "/encaminhamentos",
    "/termos",
    "/privacidade",
    "/meus-dados",
    "/ajuda",
    "/painel",
    "/painel/parceiros",
    "/sem-internet",
  ]) {
    expect(opensWithoutCpf(path), path).toBe(true);
  }
  for (const path of ["/", "/controle", "/perfil", "/lancamentos/novo", "/maisalgo", "/paineis"]) {
    expect(opensWithoutCpf(path), path).toBe(false);
  }
});
