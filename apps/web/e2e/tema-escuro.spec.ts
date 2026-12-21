import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Acessibilidade no tema escuro (RNF-QUA-08) das telas de Yure: o acessibilidade.spec.ts passa o axe
// só no tema claro, e o contraste muda de cor para cor no escuro. O tema vem do cookie `rumo_theme`,
// o mesmo que o seletor de tema grava.
const pages = [
  { path: "/lancamentos", name: "Lançamentos" },
  { path: "/importar", name: "Importar extrato" },
  { path: "/orcamento", name: "Orçamento" },
  { path: "/recorrentes", name: "Contas recorrentes" },
  { path: "/categorias", name: "Categorias" },
  { path: "/fluxo-de-caixa", name: "Fluxo de caixa" },
  { path: "/perfil", name: "Perfil" },
];

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "rumo_theme", value: "dark", url: baseURL! }]);
});

for (const { path, name } of pages) {
  test(`${name} (${path}) no tema escuro não tem falha de acessibilidade`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Espera os dados de exemplo carregarem, para o axe ver a tela pronta.
    await expect(page.getByText("Carregando…")).toHaveCount(0);

    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const problems = result.violations.map((v) => ({
      regra: v.id,
      problema: v.help,
      onde: v.nodes.map((node) => node.target.join(" ")),
    }));
    expect(problems).toEqual([]);
  });
}
