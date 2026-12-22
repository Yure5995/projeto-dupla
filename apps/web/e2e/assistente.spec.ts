import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Tela do assistente (M5-06, RF-IA-01, 03 e 04, RNF-SEG-27) com as respostas de exemplo da web: nenhuma IA
// é chamada. As regras da conversa têm testes na API (ai-conversations.test.ts).

const field = (page: Page) => page.getByRole("textbox", { name: "Sua mensagem" });
const log = (page: Page) => page.getByRole("log", { name: "Conversa" });

async function openAssistant(page: Page, path = "/assistente") {
  await page.goto(path);
  await expect(field(page)).toBeVisible();
}

async function ask(page: Page, message: string) {
  await field(page).fill(message);
  await field(page).press("Enter");
  await expect(page.getByRole("button", { name: "Enviar" })).toBeEnabled();
}

test("avisa que é uma IA e responde com a fonte do número, só com o teclado", async ({ page }) => {
  await openAssistant(page);
  await expect(page.getByRole("note")).toContainText("inteligência artificial, não com uma pessoa");

  await page.getByRole("button", { name: "Quanto tenho nas minhas contas?" }).press("Enter");
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("Quanto tenho nas minhas contas?");
  await page.keyboard.press("Enter");
  await expect(log(page).getByText("O assistente está respondendo…")).toBeVisible();

  await expect(log(page).getByText("Você tem R$ 2.450,00 somando as suas contas.")).toBeVisible();
  await expect(log(page).getByText("Assistente (IA)")).toBeVisible();
  // O foco continua no campo, vazio, pronto para a próxima pergunta.
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");

  await expect(log(page).getByText("De onde vieram os números:")).toBeVisible();
  await log(page).getByRole("link", { name: "Saldos das contas" }).click();
  await expect(page).toHaveURL(/\/contas$/);
});

test("recusa recomendar investimento e não inventa fonte", async ({ page }) => {
  await openAssistant(page);
  await ask(page, "Em qual ação eu invisto?");
  await expect(log(page).getByText(/Não posso recomendar investimentos/)).toBeVisible();
  await expect(log(page).getByRole("link")).toHaveCount(0);
});

test("Shift e Enter pulam linha e mensagem vazia não sai", async ({ page }) => {
  await openAssistant(page);
  await field(page).press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Escreva uma mensagem." })).toBeVisible();
  await field(page).pressSequentially("oi");
  await field(page).press("Shift+Enter");
  await field(page).pressSequentially("tudo bem?");
  await expect(field(page)).toHaveValue("oi\ntudo bem?");
  await expect(log(page).getByRole("listitem")).toHaveCount(0);
});

test("assistente fora do ar: avisa e a mensagem continua no campo", async ({ page }) => {
  await openAssistant(page, "/assistente?exemplo=fora-do-ar");
  await field(page).fill("Como foi o meu mês?");
  await page.getByRole("button", { name: "Enviar" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Assistente fora do ar" });
  await expect(alert).toBeVisible();
  await expect(field(page)).toHaveValue("Como foi o meu mês?");
  await expect(log(page).getByRole("listitem")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeEnabled();
});

test("avisa quando as mensagens do dia estão acabando", async ({ page }) => {
  await openAssistant(page, "/assistente?exemplo=fim-do-dia");
  await ask(page, "oi");
  await expect(page.getByText("Você ainda pode mandar 1 mensagem hoje.")).toBeVisible();
  await ask(page, "oi de novo");
  await expect(page.getByText(/última mensagem de hoje/)).toBeVisible();
});

test("começa outra conversa, volta para a guardada e apaga", async ({ page }) => {
  await openAssistant(page);
  await ask(page, "Quanto tenho?");
  await page.getByRole("button", { name: "Nova conversa" }).click();
  await expect(field(page)).toBeFocused();
  await expect(log(page).getByRole("listitem")).toHaveCount(0);
  await ask(page, "Ainda posso gastar quanto?");

  await page.getByText("Conversas guardadas (2)").click();
  await page.getByRole("listitem").getByRole("button").nth(1).click();
  await expect(log(page).getByText("Quanto tenho?")).toBeVisible();

  await page.getByRole("button", { name: "Apagar esta conversa" }).click();
  // O foco cai no botão que não apaga nada.
  await expect(page.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await page.getByRole("button", { name: "Sim, apagar" }).click();
  await expect(page.getByText("Conversa apagada.")).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(log(page).getByRole("listitem")).toHaveCount(0);
  await expect(page.getByText("Conversas guardadas (1)")).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`com conversa na tela, cabe em 320 px e passa no axe (${colorScheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.emulateMedia({ colorScheme });
    await openAssistant(page);
    await ask(page, "Quanto tenho?");
    await page.getByText("Conversas guardadas (1)").click();
    await page.getByRole("button", { name: "Apagar esta conversa" }).click();
    // Só o conteúdo, sem o menu de baixo. Fonte larga, como a de alguns celulares e a do CI.
    await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans' !important; }" });
    const outside = await page
      .locator("main > :not(nav), main > :not(nav) *")
      .evaluateAll((all) =>
        all
          .filter((e) => e.getBoundingClientRect().right > innerWidth)
          .map((e) => `${e.tagName} ${e.textContent.slice(0, 40)}`),
      );
    expect(outside).toEqual([]);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target.join(" "))])).toEqual(
      [],
    );
  });
}
