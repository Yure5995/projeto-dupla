import { expect, test } from "@playwright/test";

// Teste do Premium (M6-11, RF-PRE-01): os três planos da D-19 na aba Mais. Escolher um agradece e não pede cartão.
test("mostra os três planos; escolher um agradece, sem pedir cartão", async ({ page }) => {
  await page.goto("/mais");
  const card = page.getByRole("article").filter({
    has: page.getByRole("heading", { name: "Rumo Premium" }),
  });
  const plans = [
    { name: "Plano normal", price: "20,00", button: "Quero o plano normal" },
    { name: "Plano com IA", price: "30,00", button: "Quero o plano com IA" },
    { name: "Plano para duas pessoas", price: "40,00", button: "Quero o plano para duas pessoas" },
  ];
  await expect(card.getByRole("listitem")).toHaveCount(3);
  for (const { name, price, button } of plans) {
    const plan = card.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
    await expect(plan.getByText("por mês")).toContainText("R$");
    await expect(plan.getByText(price)).toBeVisible();
    await expect(plan.getByRole("button", { name: button, exact: true })).toBeVisible();
  }
  const notice = card.getByText("Estes planos ainda não existem", { exact: false });
  await expect(notice).toContainText("Nada é cobrado e não pedimos cartão");
  await expect(notice).toContainText("Quando existirem, terão 14 dias de teste.");

  await card.getByRole("button", { name: "Quero o plano com IA", exact: true }).click();

  await expect(card.getByRole("status")).toHaveText(
    "Obrigado! Anotamos o seu interesse no Premium.",
  );
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(card.getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("textbox")).toHaveCount(0);
});
