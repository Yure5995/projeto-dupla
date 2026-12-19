import { expect, test, type APIRequestContext } from "@playwright/test";

// O caminho de quem quer comprar (M4-07, RNF-QUA-04): diagnóstico, meta, comparador, escolha do plano,
// aceite e pedido ao parceiro. Tudo na API de verdade, sem dados de exemplo: a pessoa e os parceiros são
// fictícios e nenhum e-mail sai. Os detalhes de cada tela são testados com os dados de exemplo
// (diagnostico, meta, comparador e encaminhamento); aqui se confere que as telas conversam entre si.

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

/** O R$ da tela usa espaço que não quebra: o regex aceita qualquer espaço. */
const reais = (value: string) => new RegExp(`R\\$\\s${value.replaceAll(".", "\\.")}`);

test("diagnóstico, meta, comparador, plano e pedido ao parceiro", async ({
  page,
  request,
}, info) => {
  // A primeira compilação de cada tela no Next demora.
  test.setTimeout(180_000);
  expect.configure({ timeout: 30_000 });
  const slow = { timeout: 30_000 };
  const mailURL = info.config.metadata.mailURL as string;
  // Um e-mail por tentativa: a segunda tentativa no CI também é uma conta nova.
  const email = `meta-${Date.now()}-${info.retry}@exemplo.com`;
  const partner = "Consórcio Teste (fictício)";

  await test.step("diagnóstico, ainda sem conta", async () => {
    await page.goto("/diagnostico");
    await page.getByLabel("Carro").check(slow);
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByLabel("Daqui a mais de um ano").check();
    await page.getByRole("button", { name: "Continuar" }).click();
    await page.getByRole("button", { name: "Concluir" }).click();
    await expect(page.getByRole("status")).toContainText("Tempo até a conclusão");
  });

  await test.step("conta nova no Rumo", async () => {
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Receber código" }).click();
    await page.getByLabel("Código de 6 números").fill(await codeFor(request, mailURL, email));
    await page.getByRole("button", { name: "Confirmar código" }).click();
    await page.getByLabel("Li e aceito os Termos de uso e a Política de privacidade.").check(slow);
    await page.getByLabel("Declaro que tenho 18 anos ou mais.").check();
    await page.getByRole("button", { name: "Criar minha conta" }).click();
    await expect(page.getByText(`Você entrou como ${email}.`)).toBeVisible(slow);
  });

  await test.step("renda: um salário que se repete", async () => {
    // A tela de contas (M2-17) não está nesta pilha de branches: a conta do banco vai direto na API.
    const account = await page.request.post("/api/v1/accounts", {
      headers: { "X-Requested-With": "rumo" },
      data: { kind: "checking", name: "Banco do teste", openingBalance: 0 },
    });
    expect(account.status()).toBe(201);

    await page.goto("/recorrentes");
    await page.getByRole("radio", { name: "Entrada" }).check(slow);
    await page.getByLabel("Valor (R$)").fill("4.000,00");
    await page.getByLabel("Nome (opcional)").fill("Salário");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Salário cadastrada.")).toBeVisible(slow);
  });

  const surplus = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "Sobra por mês para a meta" }) });
  const option = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: "Consórcio sem lance" }) });

  await test.step("meta, comparador e escolha do plano", async () => {
    await page.goto("/planejar");
    await page.getByRole("radio", { name: "Carro" }).check(slow);
    await page.getByLabel("Quanto custa (R$)").fill("50.000,00");
    await page.getByLabel("Quanto já tem guardado para isso (R$)").fill("10.000,00");
    await page.getByLabel("Até quando quer comprar").fill(`${new Date().getFullYear() + 2}-12`);
    await page.getByRole("button", { name: "Criar a meta" }).click();

    // A sobra vem do salário cadastrado, e os parceiros vêm do banco.
    await expect(surplus).toContainText(reais("4.000,00"), slow);
    await expect(option.getByText(partner)).toBeVisible(slow);
    await expect(option.getByText("Cabe no seu mês", { exact: true })).toBeVisible();

    await option.getByRole("button", { name: /^Escolher este caminho/ }).click();
    await expect(page.getByText("Plano escolhido.")).toBeVisible(slow);
  });

  const ask = page.getByRole("button", { name: "Quero falar com um parceiro" });

  await test.step("o pedido pede o nome, que se preenche no perfil", async () => {
    await ask.click(slow);
    await expect(page.getByText("Falta o seu nome")).toBeVisible(slow);
    await page.getByRole("link", { name: "Preencher o nome no perfil" }).click();
    await page.getByLabel("Nome", { exact: true }).fill("Pessoa de Teste", slow);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Perfil salvo.")).toBeVisible(slow);
  });

  await test.step("aceite e pedido, com a renda marcada e as dívidas não", async () => {
    await page.goto("/planejar");
    // O plano escolhido ficou guardado.
    await expect(page.getByRole("heading", { name: "Seu plano escolhido" })).toBeVisible(slow);
    await ask.click(slow);

    const form = page.locator("form").filter({
      has: page.getByRole("heading", { name: `Falar com ${partner}` }),
    });
    await expect(form).toContainText("Pessoa de Teste", slow);
    await expect(form).toContainText(email);
    await expect(form).toContainText(reais("50.000,00"));
    await form.getByRole("checkbox", { name: /Renda média por mês/ }).check();
    await expect(form.getByRole("checkbox", { name: /Renda média por mês/ })).toHaveAccessibleName(
      reais("4.000,00"),
    );
    await expect(form.getByRole("checkbox", { name: /Total das dívidas/ })).not.toBeChecked();
    await form.getByRole("checkbox", { name: /^Autorizo o Rumo/ }).check();
    await form.getByRole("button", { name: "Autorizar e enviar" }).click();
    await expect(page.getByText("Pedido enviado ao parceiro.")).toBeVisible(slow);
  });

  await test.step("quem recebeu meus dados mostra só o que foi autorizado", async () => {
    await page.getByRole("link", { name: "Ver quem recebeu meus dados" }).click();
    const lead = page
      .locator("article")
      .filter({ has: page.getByRole("heading", { name: partner }) });
    await expect(lead).toContainText("Estado do pedido: Enviado", slow);
    await expect(lead).toContainText("Pessoa de Teste");
    await expect(lead).toContainText(email);
    await expect(lead).toContainText(reais("50.000,00"));
    await expect(lead).toContainText(reais("4.000,00"));
    await expect(lead).not.toContainText("Total das dívidas");
  });

  // Sem o aviso de prévia: os números vieram da API.
  await expect(page.getByText("dados de exemplo", { exact: false })).toHaveCount(0);
});
