import { expect, test } from "@playwright/test";

// Direitos do titular (M7-12, RNF-SEG-36): chegar pela aba Mais, baixar a cópia com o código e marcar
// e cancelar a exclusão. Sem a API, o mock aceita o código 123456.
test("baixar os dados e marcar e cancelar a exclusão a partir da aba Mais", async ({ page }) => {
  await page.goto("/mais");
  await page.getByRole("link", { name: "Ver seus direitos" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Seus direitos sobre os dados" }),
  ).toBeVisible();
  await expect(page.getByText("até 15 dias")).toBeVisible();

  await expect(page.getByRole("link", { name: "Ver quem recebeu meus dados" })).toHaveAttribute(
    "href",
    "/encaminhamentos",
  );

  const copy = page.getByRole("article").filter({ hasText: "Cópia dos seus dados" });
  await copy.getByLabel("CSV (para abrir na planilha)").check();
  await copy.getByRole("button", { name: "Mandar código para o meu e-mail" }).click();
  await copy.getByLabel("Código de 6 números").fill("999999");
  await copy.getByRole("button", { name: "Baixar meus dados" }).click();
  await expect(copy.getByRole("alert")).toHaveText("Código errado. Confira e tente de novo.");

  await copy.getByLabel("Código de 6 números").fill("123456");
  const download = page.waitForEvent("download");
  await copy.getByRole("button", { name: "Baixar meus dados" }).click();
  expect((await download).suggestedFilename()).toMatch(/^rumo-meus-dados-.*\.csv$/);
  await expect(copy.getByText(/foi baixado/)).toBeVisible();

  const deletion = page.getByRole("article").filter({ hasText: "Apagar a conta" });
  await deletion.getByRole("button", { name: "Mandar código para o meu e-mail" }).click();
  await deletion.getByLabel("Código de 6 números").fill("123456");
  await deletion.getByRole("button", { name: "Apagar minha conta" }).click();
  await expect(deletion.getByText(/está marcada para/)).toBeVisible();

  await deletion.getByRole("button", { name: "Desistir da exclusão" }).click();
  await expect(deletion.getByText("A exclusão foi cancelada. Nada foi apagado.")).toBeVisible();
  await expect(
    deletion.getByRole("button", { name: "Mandar código para o meu e-mail" }),
  ).toBeVisible();
});
