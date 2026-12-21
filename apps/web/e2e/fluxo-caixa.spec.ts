import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Tabela de movimentos por dia do Fluxo de caixa no celular (RNF-QUA-08). Ela rola para o lado, então
// precisa de um nome, receber foco e rolar pelo teclado; sem isso, quem usa teclado ou leitor de tela
// não alcança as colunas da direita.
for (const width of [320, 390]) {
  test(`fluxo de caixa a ${width} px: a tabela de movimentos não tem falha de acessibilidade`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/fluxo-de-caixa");
    await expect(page.getByText("Carregando…")).toHaveCount(0);
    await page.getByText("Ver os dias com dinheiro entrando ou saindo").click();

    const result = await new AxeBuilder({ page })
      .include("details")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);

    // Pelo teclado: a tabela recebe foco e a seta rola para o lado, até a coluna do saldo.
    const region = page.getByRole("region", { name: "Movimentos dia a dia" });
    await region.focus();
    await expect(region).toBeFocused();
    const overflows = await region.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(overflows).toBe(true);
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });
}
