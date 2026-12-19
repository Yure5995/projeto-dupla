import { expect, test } from "@playwright/test";

// Teste do Premium (M6-11, RF-PRE-01): o preço aparece na aba Mais, o clique agradece e não pede cartão.
test("clicar em Quero o Premium agradece, sem pedir cartão", async ({ page }) => {
  await page.goto("/mais");
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Rumo Premium" }),
  });
  await expect(card.getByText("por mês")).toContainText("R$");
  await expect(card.getByText("14,90")).toBeVisible();
  await expect(
    card.getByText("Nada é cobrado e não pedimos cartão", { exact: false }),
  ).toBeVisible();

  await card.getByRole("button", { name: "Quero o Premium" }).click();

  await expect(card.getByRole("status")).toHaveText(
    "Obrigado! Anotamos o seu interesse no Premium.",
  );
  await expect(card.getByRole("button", { name: "Quero o Premium" })).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});
