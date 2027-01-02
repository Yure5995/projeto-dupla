import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Calculadoras abertas (RF-IDE-81). As contas têm testes no motor; aqui se confere que a tela lê o que a
// pessoa digita, mostra a resposta e não manda nada para a API.

const calculator = (page: Page, name: string) =>
  page.getByRole("article").filter({ has: page.getByRole("heading", { level: 2, name }) });

async function fill(page: Page, name: string, values: Record<string, string>) {
  const card = calculator(page, name);
  for (const [label, value] of Object.entries(values)) await card.getByLabel(label).fill(value);
  await card.getByRole("button", { name: "Calcular" }).click();
  return card;
}

test("à vista ou parcelado, com e sem rendimento", async ({ page }) => {
  await page.goto("/calculadoras");
  const card = await fill(page, "À vista ou parcelado", {
    "Preço à vista, com o desconto": "900,00",
    "Valor de cada parcela": "100,00",
    "Número de parcelas": "10",
  });
  await expect(card).toContainText("À vista sai mais barato, por R$ 100,00.");

  await card.getByLabel("Preço à vista").fill("1.000,00");
  await expect(card).not.toContainText("sai mais barato");
  await card.getByLabel("Quanto o dinheiro guardado rende").fill("1,00");
  await card.getByRole("button", { name: "Calcular" }).click();
  await expect(card).toContainText("Parcelar sai mais barato");
});

test("álcool ou gasolina pelo consumo do carro", async ({ page }) => {
  await page.goto("/calculadoras");
  const card = await fill(page, "Álcool ou gasolina", {
    "Preço do litro do álcool": "4,000",
    "Preço do litro da gasolina": "6,000",
    "1 litro de álcool": "8",
    "1 litro de gasolina": "10",
  });
  await expect(card).toContainText("Álcool compensa: R$ 10,00 a menos a cada 100 km.");
  await expect(card).toContainText("até R$ 4,800 o litro");
});

test("até quanto posso pagar num imóvel", async ({ page }) => {
  await page.goto("/calculadoras");
  // Sem juros: 30% de R$ 10.000 são R$ 3.000 por mês, 100 meses, mais a entrada.
  const card = await fill(page, "Até quanto posso pagar num imóvel", {
    "Sua renda por mês": "10.000,00",
    "para a entrada": "100.000,00",
    "Juros do financiamento": "0",
    "Prazo em meses": "100",
  });
  await expect(card).toContainText("Cabe um imóvel de até R$ 400.000,00.");
  await expect(card).toContainText("Quem limita é a renda.");
});

test("explica o que falta e não chama a API", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) calls.push(request.url());
  });
  await page.goto("/calculadoras");
  const card = await fill(page, "Álcool ou gasolina", {});
  await expect(card).toContainText("Digite os dois preços");
  expect(calls).toEqual([]);
});

test("a aba Planejar leva às calculadoras", async ({ page }) => {
  await page.goto("/planejar");
  await page.getByRole("link", { name: "Abrir as calculadoras" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Calculadoras" })).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`com os resultados, sem falha de acessibilidade no tema ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/calculadoras");
    await fill(page, "Álcool ou gasolina", {});
    await fill(page, "À vista ou parcelado", {
      "Preço à vista, com o desconto": "900,00",
      "Valor de cada parcela": "100,00",
      "Número de parcelas": "10",
    });
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => v.id)).toEqual([]);
    // Nada passa da largura do celular.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
}
