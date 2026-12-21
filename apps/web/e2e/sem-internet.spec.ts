import { expect, test, type Page } from "@playwright/test";

// Telas principais abrindo sem internet (M7-19, RNF-DES-02). No `pnpm dev` a web não instala o service
// worker sozinha (só em produção), então o teste instala o mesmo public/sw.js e espera ele assumir a página.
test.describe.configure({ timeout: 180_000 });

async function installServiceWorker(page: Page) {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  // A instalação abre as telas principais uma vez; recarregar deixa a página nas mãos dele.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test("as telas principais abrem sem internet, com o aviso de só leitura", async ({
  page,
  context,
}) => {
  await installServiceWorker(page);

  // A internet cai com a tela aberta: aparece o aviso de só leitura.
  await context.setOffline(true);
  await expect(page.getByText(/Sem internet\. Você está vendo os últimos dados/)).toBeVisible();

  // Sem internet, as telas principais abrem pela cópia guardada. No `pnpm dev` a página guardada não
  // termina de carregar os scripts do servidor de desenvolvimento, então aqui só a página é conferida;
  // em produção o service worker guarda os scripts e o CSS de cada tela na instalação.
  for (const { path, title } of [
    { path: "/", title: "Meu mês" },
    { path: "/controle", title: "Controle" },
    { path: "/mais", title: "Mais" },
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }

  // Tela que nunca foi aberta neste aparelho mostra a página de reserva.
  await page.goto("/categorias");
  await expect(page.getByRole("heading", { level: 1, name: "Sem internet" })).toBeVisible();

  await context.setOffline(false);
  await page.goto("/categorias");
  await expect(page.getByRole("heading", { level: 1, name: "Sem internet" })).toHaveCount(0);
});

test("sair da conta apaga os dados guardados para abrir sem internet", async ({ page }) => {
  await installServiceWorker(page);
  await page.evaluate(async () => {
    const cache = await caches.open("rumo-dados");
    await cache.put("/api/v1/accounts", new Response('{"items":[],"total":0}'));
  });

  // Login de exemplo (mock): o código 000000 entra sem API.
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await page.getByRole("button", { name: "Sair" }).click();

  await expect.poll(() => page.evaluate(() => caches.has("rumo-dados"))).toBe(false);
});
