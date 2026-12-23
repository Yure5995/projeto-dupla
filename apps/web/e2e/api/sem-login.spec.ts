import { expect, test } from "@playwright/test";

// Sem sessão, com a API de verdade (#348): um aviso por tela, com o botão Entrar, e nenhum estado vazio falso.
const screens = [
  "/",
  "/calendario",
  "/cartoes",
  "/categorias",
  "/contas",
  "/controle",
  "/dividas",
  "/encaminhamentos",
  "/fluxo-de-caixa",
  "/importar",
  "/indice",
  "/lancamentos",
  "/lancamentos/novo",
  "/lembretes",
  "/orcamento",
  "/patrimonio",
  "/perfil",
  "/recorrentes",
  "/relatorios",
  "/seguranca",
  "/tags-e-regras",
];

test("telas de quem tem conta mostram um aviso só, com Entrar", async ({ page }) => {
  // A primeira compilação de cada tela no Next demora.
  test.setTimeout(240_000);
  for (const path of screens) {
    await test.step(path, async () => {
      await page.goto(path);
      const main = page.getByRole("main");
      await expect(main.getByRole("heading")).toHaveText(
        ["Entre para continuar", "Você não está na sua conta"],
        { timeout: 30_000 },
      );
      await expect(main.getByRole("alert")).toHaveCount(1);
      // O menu fica dentro do <main> e não conta.
      await expect(main.locator("a:not(nav a)")).toHaveCount(1);
      await expect(main.getByRole("link", { name: "Entrar" })).toHaveAttribute(
        "href",
        `/entrar?voltar=${encodeURIComponent(path)}`,
      );
    });
  }
});

test("o que serve sem conta continua aberto", async ({ page }) => {
  test.setTimeout(120_000);
  const main = page.getByRole("main");
  await page.goto("/planejar");
  await expect(main.getByRole("link", { name: "Entrar" })).toHaveCount(1, { timeout: 30_000 });
  await expect(main.getByRole("alert")).toHaveCount(1);
  await expect(main.locator('a[href="/licoes"]')).toBeVisible();
  await expect(main.locator('a[href="/diagnostico"]')).toBeVisible();

  for (const path of ["/licoes", "/licoes/juros"]) {
    await page.goto(path);
    await expect(main.getByRole("link", { name: "Entrar" })).toHaveCount(1, { timeout: 30_000 });
    await expect(main.getByRole("alert")).toHaveCount(1);
  }
  await page.goto("/ajuda");
  await expect(main.getByRole("heading", { level: 1, name: "Ajuda" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(main.getByRole("alert")).toHaveCount(0);
  await page.goto("/diagnostico");
  await expect(main.getByRole("radio").first()).toBeVisible({ timeout: 30_000 });

  // O layout confere o CPF em toda tela (M2-24): sem conta, isso não troca a tela pelo aviso de entrar.
  const profile = page.waitForResponse((response) => response.url().endsWith("/v1/me/profile"));
  await page.goto("/nao-existe");
  expect((await profile).status()).toBe(401);
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Página não encontrada");
  await expect(main.getByRole("alert")).toHaveCount(0);
});
