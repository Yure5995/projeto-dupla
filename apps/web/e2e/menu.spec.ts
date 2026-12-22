import { readdirSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { tabFor } from "../src/navigation-tabs";

// Menu das 5 abas (#347, RF-NAV-01) e fonte do app (#346).

/** Os endereços das páginas de `app/`, fora as partes com parâmetro, que seguem a pasta de cima. */
function routes(dir = path.join(__dirname, "../app"), base = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name.startsWith("[")
        ? []
        : routes(path.join(dir, entry.name), `${base}/${entry.name}`)
      : entry.name === "page.tsx"
        ? [base || "/"]
        : [],
  );
}

test("toda tela do app tem uma aba de origem", () => {
  // O painel não tem as abas, e /sem-internet aparece no lugar de qualquer tela.
  const app = routes().filter((r) => !r.startsWith("/painel") && r !== "/sem-internet");
  expect(app.length).toBeGreaterThan(20);
  expect(app.filter((route) => tabFor(route) === null)).toEqual([]);
});

test("a tela de dentro marca a aba de origem, e só ela", async ({ page }) => {
  for (const [route, tab, current] of [
    ["/controle", "Controle", "page"],
    ["/lancamentos/novo", "Controle", "true"],
    ["/licoes/juros", "Planejar", "true"],
    ["/dividas", "Mais", "true"],
    ["/indice", "Início", "true"],
  ] as const) {
    await page.goto(route);
    const active = page
      .getByRole("navigation", { name: "Seções do Rumo" })
      .locator("[aria-current]");
    await expect(active).toHaveCount(1);
    await expect(active).toHaveText(tab);
    await expect(active).toHaveAttribute("aria-current", current);
  }
});

for (const width of [320, 390]) {
  test(`no celular de ${width} px a barra fica embaixo e não cobre conteúdo nem foco`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/mais");
    const tabs = page.getByRole("navigation", { name: "Seções do Rumo" });
    const top = async () => (await tabs.boundingBox())!.y;
    const box = (await tabs.boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(700, 0);
    expect(await tabs.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);
    for (const link of await tabs.getByRole("link").all())
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    // Andando com o Tab pela tela inteira, nenhum controle com foco fica atrás da barra.
    const last = page.getByRole("main").getByRole("link").last();
    await page.getByRole("main").getByRole("link").first().focus();
    for (let i = 0; i < 30; i++) {
      const focused = (await page.locator(":focus").boundingBox())!;
      expect(focused.y + focused.height).toBeLessThanOrEqual(await top());
      if (await last.evaluate((link) => link === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(last).toBeFocused();

    // No fim da página, o último conteúdo termina acima da barra, que continua no lugar.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const main = (await page.getByRole("main").boundingBox())!;
    expect(main.y + main.height).toBeLessThanOrEqual((await top()) + 1);
    expect(await top()).toBe(box.y);

    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
}

test("no computador o menu fica ao lado do conteúdo e acompanha a rolagem", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await page.goto("/");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  const tabs = page.getByRole("navigation", { name: "Seções do Rumo" });
  const box = (await tabs.boundingBox())!;
  const main = (await page.getByRole("main").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(main.x);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(tabs).toBeInViewport({ ratio: 1 });
});

test("o nome Rumo leva ao Início", async ({ page }) => {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Rumo, ir para o Início" }).click();
  await expect(page).toHaveURL("/");
});

test("a Nunito vem da própria web, sem pedido a outro site", async ({ page, baseURL }) => {
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(baseURL!)) outside.push(url);
  });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family),
  );
  expect(loaded).toContain("Nunito");
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(
    /^"?Nunito/,
  );
  expect(outside).toEqual([]);
});
