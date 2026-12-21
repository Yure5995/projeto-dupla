import { randomInt } from "node:crypto";

import { expect, test, type APIRequestContext } from "@playwright/test";
import { cpfCheckDigits } from "@rumo/tipos";

// O caminho principal de quem chega (M2-21, RNF-QUA-04): criar a conta no Rumo, cadastrar a conta do
// banco, lançar um gasto e ver o saldo no Início. Tudo na API de verdade, sem dados de exemplo.

async function codeFor(request: APIRequestContext, mailURL: string, email: string) {
  let code: string | null = null;
  await expect
    .poll(async () => {
      const response = await request.get(`${mailURL}/?email=${encodeURIComponent(email)}`);
      code = ((await response.json()) as { code: string | null }).code;
      return code;
    })
    .not.toBeNull();
  return code!;
}

// CPF fictício, sorteado na hora: cada CPF abre uma conta só (M2-24).
function freshCpf() {
  const base = String(randomInt(100_000_000, 999_999_999));
  return base + cpfCheckDigits(base);
}

test("cadastro, conta, lançamento e saldo no Início", async ({ page, request }, info) => {
  // A primeira compilação de cada tela no Next demora.
  test.setTimeout(120_000);
  expect.configure({ timeout: 30_000 });
  const slow = { timeout: 30_000 };
  const mailURL = info.config.metadata.mailURL as string;
  // Um e-mail por tentativa: a segunda tentativa no CI também é uma conta nova.
  const email = `novo-${Date.now()}-${info.retry}@exemplo.com`;

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill(await codeFor(request, mailURL, email));
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await page.getByLabel("CPF", { exact: true }).fill(freshCpf(), slow);
  await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check();
  await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
  await page.getByRole("button", { name: "Criar minha conta" }).click();
  await expect(page.getByText(`Você entrou como ${email}.`)).toBeVisible(slow);

  await page.goto("/contas");
  await page.getByLabel("Nome da conta").fill("Banco do teste");
  await page.getByLabel("Saldo inicial (R$)").fill("1.000,00");
  await page.getByRole("button", { name: "Cadastrar conta" }).click();
  await expect(page.getByText("Conta Banco do teste cadastrada.")).toBeVisible(slow);

  await page.goto("/lancamentos");
  await page.getByLabel("Valor (R$)").fill("40,50");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento salvo.")).toBeVisible(slow);

  await page.goto("/");
  const balance = page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: "Saldo disponível" }) });
  await expect(balance).toContainText("959,50", slow);
  // Sem o aviso de prévia: os números vieram da API.
  await expect(page.getByText("dados de exemplo")).toHaveCount(0);
});
