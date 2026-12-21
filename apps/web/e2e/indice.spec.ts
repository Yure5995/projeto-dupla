import { expect, test } from "@playwright/test";

// Tela do Índice Rumo (M6-10, RF-IND-01) com os dados de exemplo da web, que passam pela mesma conta do
// motor (M6-08). O relógio fica parado em 18/12/2026, para a nota ser sempre a mesma. As regras de
// verdade têm testes no motor e na API (M6-09).

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
});

test("o Início mostra a nota e leva para a tela do Índice", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("article").filter({ hasText: "Índice Rumo" });
  await expect(card.getByText("77 de 100")).toBeVisible();
  await card.getByRole("link", { name: "Ver o Índice" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Índice Rumo" })).toBeVisible();
});

test("a tela mostra a nota, o período e cada fator explicado", async ({ page }) => {
  await page.goto("/indice");
  await expect(page.getByText("Carregando…")).toHaveCount(0);

  await expect(page.getByText("De 21/11/2026 a 18/12/2026")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Índice Rumo" })).toBeVisible();
  await expect(page.getByText("77", { exact: true })).toBeVisible();

  const factor = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });

  const recording = factor("Lançou nas últimas semanas");
  await expect(recording.getByText("75%")).toBeVisible();
  await expect(recording.getByText(/3 de 4 semanas com lançamento/)).toBeVisible();
  await expect(recording.getByText(/Vale 29 pontos da nota/)).toBeVisible();
  await expect(
    recording.getByText("Lance seus gastos pelo menos uma vez por semana."),
  ).toBeVisible();

  await expect(factor("Contas pagas em dia").getByText(/2 de 3 contas pagas em dia/)).toBeVisible();
  await expect(factor("Dentro do orçamento").getByText(/3 de 4 limites respeitados/)).toBeVisible();

  const forecast = factor("Saldo previsto sem ficar negativo");
  await expect(forecast.getByText("100%")).toBeVisible();
  await expect(forecast.getByText("Está tudo certo neste fator.")).toBeVisible();

  // Sem meta, o fator fica de fora da nota e diz como passar a contar.
  const goal = factor("Progresso da meta");
  await expect(goal.getByText("Ainda não conta")).toBeVisible();
  await expect(goal.getByRole("progressbar")).toHaveCount(0);
  await expect(goal.getByText(/Vai valer até 15 pontos da nota/)).toBeVisible();
  await expect(
    goal.getByText("Crie uma meta de compra para o progresso contar no seu índice."),
  ).toBeVisible();

  await expect(page.getByText(/Ele não é nota de crédito/)).toBeVisible();
});

test("cada fator que dá para melhorar leva aonde resolver", async ({ page }) => {
  await page.goto("/indice");
  // O fator que já está em 100% não tem link.
  await expect(page.getByRole("link", { name: "Ver o fluxo de caixa" })).toHaveCount(0);
  await page.getByRole("link", { name: "Ver o calendário de contas" }).click();
  await expect(page).toHaveURL(/\/calendario$/);
});

test("quem começou agora vê que ainda não dá para calcular", async ({ page }) => {
  await page.goto("/indice?exemplo=novo");
  await expect(page.getByText("Ainda não dá para calcular")).toBeVisible();
  await expect(page.getByText("pelo menos 14 dias de uso")).toBeVisible();
  await expect(page.getByText("de 100", { exact: true })).toHaveCount(0);
});
