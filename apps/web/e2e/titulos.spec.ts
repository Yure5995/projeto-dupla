import { readdirSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Cada página com título próprio na aba do navegador (#350, WCAG 2.4.2). A lista sai da pasta `app`:
// uma tela nova sem título falha aqui.
const app = path.join(__dirname, "..", "app");
const routes = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => "/" + path.dirname(file).split(path.sep).join("/"))
  .map((route) => (route === "/." ? "/" : route.replace("[licao]", "juros")))
  .sort();

// O título destas entra junto com o trabalho em curso nas telas de lançamentos, cartões e categorias.
const pending = ["/cartoes", "/categorias", "/lancamentos", "/lancamentos/novo"];

test("cada página tem um título só dela", async ({ request }) => {
  // A primeira compilação de cada tela no Next demora.
  test.setTimeout(240_000);
  const seen = new Map<string, string>();
  for (const route of routes.filter((item) => !pending.includes(item))) {
    const html = await (await request.get(route)).text();
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
    expect.soft(title, route).toMatch(/^.+ · Rumo$/);
    expect.soft(seen.get(title), `${route} repete o título "${title}"`).toBeUndefined();
    seen.set(title, route);
  }
  expect(seen.size).toBeGreaterThan(20);
});

test("o título muda ao trocar de tela pelo menu", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Meu mês · Rumo");
  await page.getByRole("link", { name: "Planejar", exact: true }).first().click();
  await expect(page).toHaveTitle("Planejar · Rumo");
});
