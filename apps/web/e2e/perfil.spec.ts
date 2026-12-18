import { expect, test } from "@playwright/test";

// Perfil (M2-20, RF-CON-09): chegar pela aba Mais, mudar o nome e apagar a cidade.
test("editar nome e cidade a partir da aba Mais", async ({ page }) => {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Ver e editar o perfil" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Seu perfil" })).toBeVisible();

  await expect(page.getByText("***.982.247-**")).toBeVisible();

  await page.getByLabel("Nome").fill("  Bia   Lima ");
  await page.getByLabel("Cidade").fill("");
  await page.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByText("Perfil salvo.")).toBeVisible();
  await expect(page.getByLabel("Nome")).toHaveValue("Bia Lima");
  await expect(page.getByLabel("Cidade")).toHaveValue("");
});
