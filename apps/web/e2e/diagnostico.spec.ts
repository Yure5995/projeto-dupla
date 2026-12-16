import { expect, test, type Page } from "@playwright/test";

// Diagnóstico, parte 1 (M2-13): objetivo e prazo em etapas, com o rascunho guardado neste navegador.
const key = "rumo.diagnosis.draft.v1";

async function seed(page: Page, raw: string) {
  await page.addInitScript(
    ([k, v]) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(k, v);
        sessionStorage.setItem("seeded", "1");
      }
    },
    [key, raw] as const,
  );
}

test("fazer o diagnóstico, recarregar no meio e concluir", async ({ page }) => {
  await page.goto("/diagnostico");
  await expect(page.getByText("Etapa 1 de 3")).toBeVisible();
  await page.getByLabel("Moto").check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Etapa 2 de 3")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Etapa 2 de 3")).toBeVisible();
  await page.getByLabel("Em até um ano").check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Etapa 3 de 3")).toBeVisible();
  await page.getByRole("button", { name: "Concluir" }).click();
  await expect(page.getByRole("status")).toContainText("Tempo até a conclusão");

  const first = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).completedAt, key);
  await page.getByRole("button", { name: "Editar escolhas" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Concluir" }).click();
  const second = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).completedAt, key);
  expect(second).toBe(first);
});

const broken = [
  { name: "texto que não é JSON", raw: "{nada", step: 1 },
  {
    name: "objetivo desconhecido",
    raw: JSON.stringify({
      step: 3,
      goal: "barco",
      horizon: "soon",
      startedAt: 1,
      completedAt: null,
    }),
    step: 1,
  },
  {
    name: "etapa 4 sem conclusão",
    raw: JSON.stringify({ step: 4, goal: "car", horizon: "soon", startedAt: 1, completedAt: null }),
    step: 3,
  },
  {
    name: "etapa 3 sem prazo",
    raw: JSON.stringify({ step: 3, goal: "home", horizon: null, startedAt: 1, completedAt: null }),
    step: 2,
  },
];

for (const { name, raw, step } of broken) {
  test(`rascunho com ${name} volta para a etapa certa`, async ({ page }) => {
    await seed(page, raw);
    await page.goto("/diagnostico");
    await expect(page.getByText(`Etapa ${step} de 3`)).toBeVisible();
  });
}
