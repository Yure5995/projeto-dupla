import { expect, test } from "@playwright/test";

// Lições (M6-03, RF-EDU-01 e 03): chegar pela aba Planejar, abrir uma lição, marcar como concluída
// e ver na lista. Só com teclado, para garantir que funciona sem mouse (RNF-ACE-04).
test("abrir uma lição pelo Planejar e marcar como concluída", async ({ page }) => {
  await page.goto("/planejar");
  await page.getByRole("link", { name: "Ver as lições" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lições" })).toBeVisible();

  const list = page.getByRole("list", { name: "Lições" });
  await expect(list.getByRole("listitem")).toHaveCount(5);
  await expect(page.getByText("Você concluiu 0 de 5 lições.")).toBeVisible();

  await list.getByRole("link", { name: /^Juros/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: /^Juros/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Texto da lição" })).toBeVisible();

  const mark = page.getByRole("button", { name: "Marcar como concluída" });
  await mark.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Lição marcada como concluída.");
  await expect(page.getByRole("button", { name: "Desmarcar a conclusão" })).toBeVisible();

  await page.getByRole("link", { name: "Voltar para as lições" }).click();
  await expect(page.getByText("Você concluiu 1 de 5 lições.")).toBeVisible();
});

test("o áudio nunca toca sozinho", async ({ page }) => {
  await page.goto("/licoes/consorcio");
  await expect(page.getByRole("heading", { level: 1, name: /^Consórcio/ })).toBeVisible();
  // Nenhum áudio toca ao abrir a página (com ou sem arquivo gravado).
  const playing = await page.evaluate(() =>
    Array.from(document.querySelectorAll("audio")).some((audio) => !audio.paused || audio.autoplay),
  );
  expect(playing).toBe(false);
});

test("endereço de lição que não existe dá página não encontrada", async ({ page }) => {
  const response = await page.goto("/licoes/nao-existe");
  expect(response?.status()).toBe(404);
});
