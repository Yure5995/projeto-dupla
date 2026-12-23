import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { httpAdminClient } from "../src/admin/client";

// Painel interno (M7-04, RF-ADM-01, RNF-SEG-40), com os dados de exemplo: o código do e-mail é 000000, o do app
// autenticador é 123456 e o de cadastro é TESTE. As regras de verdade estão nos testes da API (admin.test.ts).

const alert = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

async function emailStep(page: Page, email: string) {
  await page.goto("/painel");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números do e-mail").fill("000000");
  await page.getByRole("button", { name: "Continuar" }).click();
}

async function enter(page: Page, email = "ana@exemplo.com") {
  await emailStep(page, email);
  await page.getByLabel("Código de 6 números do app autenticador").fill("123456");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Menu do painel" })).toBeVisible();
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((node) => node.target.join(" "))])).toEqual([]);
}

test("primeiro acesso: cadastra o app autenticador e entra, sem guardar o segredo", async ({
  page,
}) => {
  const secret = "AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHH";
  const requests: string[] = [];
  const logs: string[] = [];
  page.on("request", (request) => requests.push(request.url() + (request.postData() ?? "")));
  page.on("console", (message) => logs.push(message.text()));

  await emailStep(page, "novo.admin@exemplo.com");
  await page.getByLabel("Código de cadastro").fill("ERRADO");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(alert(page, "Código de cadastro errado ou vencido.")).toBeVisible();
  await page.getByLabel("Código de cadastro").fill("teste");
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByRole("img", { name: /QR code/ })).toBeVisible();
  await expect(page.getByText("AAAA BBBB CCCC DDDD EEEE FFFF GGGG HHHH")).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel("Código de 6 números que apareceu no app").fill("123456");
  await page.getByRole("button", { name: "Confirmar e entrar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Painel interno" })).toBeVisible();

  const kept = await page.evaluate(() =>
    [location.href, document.cookie, JSON.stringify(localStorage), JSON.stringify(sessionStorage)]
      .concat(document.documentElement.outerHTML)
      .join("\n"),
  );
  for (const text of [kept, ...requests, ...logs]) {
    expect(text).not.toContain(secret);
    expect(text).not.toContain("AAAA BBBB");
    expect(text).not.toContain("otpauth:");
  }
});

test("dado mascarado: mostra só quando pede, esconde depois de 1 minuto e ao pedir", async ({
  page,
}) => {
  await page.clock.install();
  await enter(page);
  await expect(page.getByText("a***@exemplo.com")).toBeVisible();
  await expect(page.getByText("ana@exemplo.com")).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole("button", { name: "Mostrar e-mail" }).click();
  await expect(page.getByText("ana@exemplo.com")).toBeVisible();
  await page.getByRole("button", { name: "Esconder e-mail" }).click();
  await expect(page.getByText("ana@exemplo.com")).toHaveCount(0);

  await page.getByRole("button", { name: "Mostrar e-mail" }).click();
  await expect(page.getByText("ana@exemplo.com")).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByText("ana@exemplo.com")).toHaveCount(0);
  await expect(page.getByText("a***@exemplo.com")).toBeVisible();
});

test("se a auditoria não gravar, o dado continua mascarado", async ({ page }) => {
  await enter(page, "erro@exemplo.com");
  await page.getByRole("button", { name: "Mostrar e-mail" }).click();
  await expect(alert(page, "Não deu para falar com o servidor.")).toBeVisible();
  await expect(page.getByText("e***@exemplo.com")).toBeVisible();
  await expect(page.getByText("erro@exemplo.com")).toHaveCount(0);
});

test("código errado do app autenticador não entra, e quem não é admin é recusado", async ({
  page,
}) => {
  await emailStep(page, "ana@exemplo.com");
  await page.getByLabel("Código de 6 números do app autenticador").fill("654321");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(alert(page, "Código errado, vencido ou já usado.")).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);

  await emailStep(page, "comum@exemplo.com");
  await expect(alert(page, "Esta área é só para administradores.")).toBeVisible();
});

test("layout próprio: sem as 5 abas, sem link no app, e sair volta para a entrada", async ({
  page,
}) => {
  for (const path of ["/", "/mais", "/perfil", "/entrar"]) {
    await page.goto(path);
    await expect(page.getByRole("link", { name: "Planejar" }).first()).toBeVisible();
    await expect(page.locator('a[href^="/painel"]')).toHaveCount(0);
  }
  await page.goto("/painel");
  await expect(page.getByRole("heading", { level: 1, name: "Entrar no painel" })).toBeVisible();
  await expect(page.getByRole("link")).toHaveCount(0);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  await enter(page);
  await expect(page.getByRole("link")).toHaveText([
    "Início",
    "Encaminhamentos",
    "Parceiros",
    "Métricas",
    "Conversas da IA",
  ]);
  await page.getByRole("button", { name: "Sair do painel" }).click();
  await expect(page.getByRole("status")).toHaveText("Você saiu do painel.");
  await expect(page.getByRole("heading", { level: 1, name: "Entrar no painel" })).toBeVisible();
});

test("cliente da API: segredo só no corpo da resposta e erro não revela", async () => {
  const calls: { path: string; init: RequestInit }[] = [];
  const original = globalThis.fetch;
  const answer = (status: number, body: unknown) => {
    globalThis.fetch = (async (path: string, init: RequestInit) => {
      calls.push({ path, init });
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  };
  try {
    answer(200, { secret: "SEGREDO", otpauthUrl: "otpauth://x" });
    expect(await httpAdminClient.setup("CADASTRO")).toMatchObject({ ok: true, secret: "SEGREDO" });
    expect(calls[0]).toMatchObject({
      path: "/api/v1/admin/second-factor/setup",
      init: { method: "POST", cache: "no-store", body: '{"setupCode":"CADASTRO"}' },
    });
    answer(500, { code: "internal_error", message: "Erro.", email: "ana@exemplo.com" });
    expect(await httpAdminClient.revealEmail()).toEqual({
      ok: false,
      code: "internal_error",
      message: "Erro.",
    });
    expect(calls[1]).toMatchObject({ path: "/api/v1/admin/me/email/reveal" });
  } finally {
    globalThis.fetch = original;
  }
});
