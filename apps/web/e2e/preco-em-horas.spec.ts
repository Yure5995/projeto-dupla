import { expect, test } from "@playwright/test";

// Preço em horas de trabalho (RF-IDE-60), na aba Planejar. Sem a API, a renda de teste é R$ 5.200,00.
test("mostra o preço em dias de trabalho e deixa trocar a renda e a jornada", async ({ page }) => {
  await page.goto("/planejar");
  const card = page.locator("article", {
    has: page.getByRole("heading", { name: "Quanto custa em horas de trabalho" }),
  });
  const income = card.getByLabel("Quanto você recebe por mês (R$)");
  await expect(income).toHaveValue(/5\.200,00/);

  await card.getByLabel("Preço da compra (R$)").fill("720,00");
  await card.getByRole("button", { name: "Ver em horas" }).click();
  await expect(card).toContainText("Custa 3 dias do seu trabalho.");
  await expect(card).toContainText(/Sua hora vale R\$\s30,00\./);

  // Mudar um campo tira a resposta antiga da tela.
  await income.fill("2.600");
  await expect(card).not.toContainText("Custa");
  await card.getByLabel("Preço da compra (R$)").fill("45,00");
  await card.getByRole("button", { name: "Ver em horas" }).click();
  await expect(card).toContainText("Custa 3 horas do seu trabalho.");
});

test("explica o que falta em vez de fazer a conta errada", async ({ page }) => {
  await page.goto("/planejar");
  const card = page.locator("article", {
    has: page.getByRole("heading", { name: "Quanto custa em horas de trabalho" }),
  });
  await expect(card.getByLabel("Quanto você recebe por mês (R$)")).toHaveValue(/5\.200,00/);
  const submit = card.getByRole("button", { name: "Ver em horas" });
  await submit.click();
  await expect(card.getByRole("alert")).toHaveText("Informe o preço em reais, como 350,00.");

  await card.getByLabel("Preço da compra (R$)").fill("350");
  await card.getByLabel("Horas de trabalho por dia").fill("30");
  await submit.click();
  await expect(card.getByRole("alert")).toHaveText(
    "Informe de 1 a 24 horas por dia, sem quebrados.",
  );
});
