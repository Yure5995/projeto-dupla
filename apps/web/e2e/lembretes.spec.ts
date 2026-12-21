import { expect, test } from "@playwright/test";

// Lembretes (M6-05, RF-LEM-03): chegar pela aba Mais, desligar um lembrete e mudar o horário do outro.
test("desligar o lembrete de conta e mudar o horário do aporte a partir da aba Mais", async ({
  page,
}) => {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Escolher lembretes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lembretes" })).toBeVisible();

  const bill = page.getByRole("article").filter({ hasText: "Conta a vencer" });
  await expect(bill.getByLabel("Receber este lembrete")).toBeChecked();
  await bill.getByLabel("Receber este lembrete").uncheck();
  await bill.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText('Lembrete "Conta a vencer" salvo.')).toBeVisible();
  await expect(bill.getByLabel("Receber este lembrete")).not.toBeChecked();

  const goal = page.getByRole("article").filter({ hasText: "Aporte da meta" });
  await expect(goal.getByLabel("Por onde")).toHaveValue("email");
  await goal.getByLabel("A partir de").selectOption({ label: "19:00" });
  await goal.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText('Lembrete "Aporte da meta" salvo.')).toBeVisible();
  await expect(goal.getByLabel("A partir de")).toHaveValue("19");
  await expect(goal.getByLabel("Receber este lembrete")).toBeChecked();
});
