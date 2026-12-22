import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { httpAdminClient } from "../src/admin/client";

// Tela de métricas do painel (M7-06, RF-ADM-02), com os dados de exemplo no formato de GET /v1/admin/metrics (M7-05):
// a turma desta semana e o mês atual têm menos de 30 pessoas. Quem barra de verdade é a API (metrics.test.ts).

async function enter(page: Page) {
  await page.goto("/painel/metricas");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByRole("button", { name: "Receber código" }).click();
  await page.getByLabel("Código de 6 números do e-mail").fill("000000");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Código de 6 números do app autenticador").fill("123456");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Métricas das hipóteses" }),
  ).toBeVisible();
}

const metric = (page: Page, name: string): Locator =>
  page.getByRole("article", { name, exact: true });

test("cada métrica com a meta da D-16, o período e o número, em gráfico e tabela", async ({
  page,
}) => {
  await enter(page);
  await expect(page.getByRole("link", { name: "Métricas" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("Só números somados, sem dizer quem.")).toBeVisible();

  const goals = [
    ["Diagnóstico concluído em 7 dias", "Meta (D-16): 60% dos cadastrados da turma"],
    ["Ativos na semana 4", "Meta (D-16): 25% da turma"],
    ["Mudança de caminho", "Meta (D-16): 25% de quem escolheu um plano"],
    ["Cliques no Premium", "Meta (D-16): 5% dos ativos no mês"],
    ["Contratos por plano escolhido", "Meta (D-16): 2% dos planos escolhidos no mês"],
    ["Contratos por ativo", "Meta (D-16): 0,5% dos ativos no mês"],
  ];
  for (const [name, goal] of goals) {
    const card = metric(page, name!);
    await expect(card.getByText(goal!)).toBeVisible();
    // O gráfico tem um resumo em texto, e a tabela tem todos os números.
    await expect(card.getByRole("img")).toHaveAttribute("aria-label", new RegExp(`^${name}, de `));
    await expect(card.getByRole("table")).toBeVisible();
  }

  // 8 turmas e 6 meses por padrão; a mais nova vem primeiro na tabela.
  const diagnosis = metric(page, "Diagnóstico concluído em 7 dias");
  const rows = diagnosis.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(8);
  await expect(rows.first()).toContainText("Semana de");
  await expect(rows.first()).toContainText("Menos de 30 pessoas");
  await expect(rows.first().getByRole("cell").first()).toHaveText("—");
  await expect(rows.nth(1).getByRole("cell").first()).toHaveText(/^\d+(,\d)?%$/);
  await expect(metric(page, "Cliques no Premium").locator("tbody tr")).toHaveCount(6);
  await expect(metric(page, "Encaminhamentos aos parceiros").locator("tbody tr")).toHaveCount(6);
  await expect(
    metric(page, "Encaminhamentos aos parceiros").locator("tbody tr").first(),
  ).toContainText("(até agora)");

  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((node) => node.target.join(" "))])).toEqual([]);
});

test("escolher quantas turmas e quantos meses muda a tabela", async ({ page }) => {
  await enter(page);
  await page.getByLabel("Turmas (semanas de cadastro)").selectOption("4");
  await page.getByLabel("Meses").selectOption("12");
  await expect(
    metric(page, "Ativos na semana 4").getByRole("table").locator("tbody tr"),
  ).toHaveCount(4);
  await expect(
    metric(page, "Contratos por ativo").getByRole("table").locator("tbody tr"),
  ).toHaveCount(12);
});

test("sem entrar, o endereço das métricas mostra só a entrada do painel", async ({ page }) => {
  await page.goto("/painel/metricas");
  await expect(page.getByRole("heading", { level: 1, name: "Entrar no painel" })).toBeVisible();
  await expect(page.getByText("Métricas das hipóteses")).toHaveCount(0);
});

test("cliente da API: pede as métricas com turmas e meses e recusa resposta fora do contrato", async () => {
  const report = {
    generatedAt: "2026-12-19T12:00:00.000Z",
    minPeople: 30,
    cohorts: [
      {
        cohort: "2026-12-14",
        signups: 40,
        diagnosisIn7Days: { count: 25, rate: 0.625, target: 0.6, final: false },
        activeInWeek4: { count: 0, rate: 0, target: 0.25, final: false },
        pathChange: { count: 3, rate: null, target: 0.25, planners: 12 },
      },
    ],
    months: [
      {
        month: "2026-12",
        final: false,
        active: 100,
        premiumClicks: { count: 4, rate: 0.04, target: 0.05 },
        leadsSent: 6,
        contracts: 1,
        contractsPerPlan: { count: 1, rate: 0.025, target: 0.02, plans: 40 },
        contractsPerActive: { count: 1, rate: 0.01, target: 0.005 },
      },
    ],
  };
  const paths: string[] = [];
  const original = globalThis.fetch;
  const answer = (status: number, body: unknown) => {
    globalThis.fetch = (async (path: string, init: RequestInit) => {
      paths.push(`${init.method} ${path}`);
      return new Response(JSON.stringify(body), { status });
    }) as typeof fetch;
  };
  try {
    answer(200, report);
    expect(await httpAdminClient.metrics({ cohorts: 4, months: 3 })).toEqual({ ok: true, report });
    expect(paths[0]).toBe("GET /api/v1/admin/metrics?cohorts=4&months=3");

    answer(200, { ...report, cohorts: [{ ...report.cohorts[0], signups: -1 }] });
    expect(await httpAdminClient.metrics({ cohorts: 4, months: 3 })).toMatchObject({
      ok: false,
      code: "unexpected_error",
    });

    answer(401, { code: "session_expired", message: "Sua sessão do painel acabou." });
    expect(await httpAdminClient.metrics({ cohorts: 8, months: 6 })).toEqual({
      ok: false,
      code: "session_expired",
      message: "Sua sessão do painel acabou.",
    });
  } finally {
    globalThis.fetch = original;
  }
});
