import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { safeReturnPath } from "../src/auth/return-path";

// Aviso de sessão não aberta (#348). No modo de exemplo só Calendário e Dívidas falam com a API; as outras
// telas são conferidas com a API ligada, em e2e/api/sem-login.spec.ts.
const signedOut = {
  status: 401,
  json: { code: "unauthenticated", message: "Entre na sua conta." },
};

test("sem sessão, um aviso só, e depois do login volta para a tela", async ({ page }) => {
  let session = false;
  await page.route("**/api/v1/debts", (route) =>
    route.fulfill(
      session
        ? {
            json: {
              debts: [],
              monthlyIncome: 0,
              totalMonthlyPayment: 0,
              totalIncomeShare: null,
              mostExpensiveKnownDebtId: null,
            },
          }
        : signedOut,
    ),
  );
  await page.goto("/dividas");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Entre para continuar");
  await expect(main.getByRole("alert")).toHaveCount(1);
  const result = await new AxeBuilder({ page }).include("main").analyze();
  expect(result.violations.map((v) => v.id)).toEqual([]);

  await main.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL("/entrar?voltar=%2Fdividas");
  // Sair para ler os termos e voltar ao cadastro não perde a tela de origem.
  await page.goto("/termos");
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números").fill("000000");
  session = true;
  await page.getByRole("button", { name: "Confirmar código" }).click();
  await expect(page).toHaveURL("/dividas");
  await expect(page.getByRole("heading", { level: 1, name: "Dívidas" })).toBeVisible();
  await expect(page.getByText("Nenhuma dívida cadastrada no diagnóstico.")).toBeVisible();
});

test("o aviso não acompanha a pessoa para outra tela", async ({ page }) => {
  await page.route("**/api/v1/debts", (route) => route.fulfill(signedOut));
  await page.goto("/dividas");
  await expect(page.getByRole("heading", { level: 1, name: "Entre para continuar" })).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Mais", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mais" })).toBeVisible();
});

test("a volta do login só aceita telas do próprio app", () => {
  expect(safeReturnPath("/contas?mes=2026-12")).toBe("/contas?mes=2026-12");
  for (const bad of [
    "https://site.com",
    "//site.com",
    "/\\site.com",
    "/\t/site.com",
    "/.//site.com",
    "javascript:alert(1)",
    "/entrar",
    "/entrar/",
    "/painel",
    "/api/v1/me",
    "",
    null,
  ])
    expect(safeReturnPath(bad), String(bad)).toBeNull();
});
