import { expect, test } from "@playwright/test";

import { freshCpf } from "./fresh-cpf";

// Do "gastei 40 no mercado" ao saldo (M5-06, M5-07 e M5-08), na API de verdade com banco em memória. A IA é
// o provedor falso: as respostas dela saem daqui, por `POST /ia` no servidor do teste.

test("gasto contado ao assistente só entra depois de a pessoa confirmar", async ({
  page,
  request,
}, info) => {
  // A primeira compilação de cada tela no Next demora.
  test.setTimeout(120_000);
  const slow = { timeout: 30_000 };
  const mailURL = info.config.metadata.mailURL as string;
  const email = `assistente-${Date.now()}-${info.retry}@exemplo.com`;

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  let code: string | null = null;
  await expect
    .poll(async () => {
      const response = await request.get(`${mailURL}/?email=${encodeURIComponent(email)}`);
      code = ((await response.json()) as { code: string | null }).code;
      return code;
    }, slow)
    .not.toBeNull();
  await page.getByLabel("Código de 6 números").fill(code!);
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

  const scripted = await request.post(`${mailURL}/ia`, {
    data: [
      {
        toolCalls: [
          { id: "1", name: "propor_lancamento", arguments: { reais: 40, category: "mercado" } },
        ],
      },
      { text: "Confira o gasto e confirme." },
    ],
  });
  expect(scripted.ok()).toBe(true);

  await page.goto("/assistente");
  const field = page.getByRole("textbox", { name: "Sua mensagem" });
  await field.fill("gastei 40 no mercado", slow);
  await field.press("Enter");
  const card = page.getByRole("region", { name: "Conferir o gasto" });
  await expect(card.getByLabel("Valor (R$)")).toHaveValue("40,00", slow);
  // Só há uma conta, então a API já soube qual é.
  await expect(card.getByLabel(/^Conta/).locator("option:checked")).toHaveText("Banco do teste");
  await expect(card.getByLabel(/^Categoria/).locator("option:checked")).toHaveText("Mercado");

  // Proposto não é gravado.
  const entries = async () => {
    const response = await page.request.get("/api/v1/entries");
    const { items } = (await response.json()) as { items: { kind: string; amount: number }[] };
    return items.filter((entry) => entry.kind === "expense").map((entry) => entry.amount);
  };
  expect(await entries()).toEqual([]);

  await card.getByLabel("Valor (R$)").fill("45,90");
  await card.getByRole("button", { name: "Confirmar gasto" }).click();
  await expect(page.getByText(/Gasto de R\$\s45,90 em .* salvo\./)).toBeVisible(slow);
  expect(await entries()).toEqual([4_590]);

  // A conversa ficou guardada, sem o cartão, e apagar leva tudo.
  await page.reload();
  await expect(page.getByText("gastei 40 no mercado")).toBeVisible(slow);
  await expect(page.getByText(/O cartão deste gasto não está mais aberto/)).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.getByRole("button", { name: "Apagar esta conversa" }).click();
  await page.getByRole("button", { name: "Sim, apagar" }).click();
  await expect(page.getByText("Conversa apagada.")).toBeVisible(slow);
  await page.reload();
  await expect(page.getByText("Pergunte sobre as suas contas", { exact: false })).toBeVisible(slow);
  expect(await entries()).toEqual([4_590]);
});
