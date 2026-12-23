import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Acessibilidade básica nas telas principais (RNF-QUA-08): nenhuma falha de WCAG 2.1 A e AA que o axe
// consegue achar sozinho. Tela nova importante entra nesta lista.
const pages = [
  { path: "/", name: "Início" },
  { path: "/controle", name: "Controle" },
  { path: "/contas", name: "Contas" },
  { path: "/lancamentos", name: "Lançamentos" },
  { path: "/importar", name: "Importar extrato" },
  { path: "/orcamento", name: "Orçamento" },
  { path: "/recorrentes", name: "Contas recorrentes" },
  { path: "/relatorios", name: "Relatórios" },
  { path: "/tags-e-regras", name: "Tags e regras" },
  { path: "/planejar", name: "Planejar" },
  { path: "/assistente", name: "Assistente" },
  { path: "/encaminhamentos", name: "Quem recebeu meus dados" },
  { path: "/indice", name: "Índice Rumo" },
  { path: "/diagnostico", name: "Diagnóstico" },
  { path: "/licoes", name: "Lições" },
  { path: "/licoes/juros", name: "Lição de juros" },
  { path: "/mais", name: "Mais" },
  { path: "/patrimonio", name: "Patrimônio" },
  { path: "/perfil", name: "Perfil" },
  { path: "/direitos", name: "Direitos do titular" },
  { path: "/lembretes", name: "Lembretes" },
  { path: "/seguranca", name: "Segurança" },
  { path: "/entrar", name: "Entrar" },
  { path: "/termos", name: "Termos de uso" },
  { path: "/privacidade", name: "Política de privacidade" },
  { path: "/sem-internet", name: "Sem internet" },
  // Os outros passos do painel (cadastro com QR code e tela de dentro) passam pelo axe em painel.spec.ts.
  { path: "/painel", name: "Entrada do painel" },
];

for (const { path, name } of pages) {
  test(`${name} (${path}) não tem falha de acessibilidade`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Espera os dados de exemplo carregarem, para o axe ver a tela pronta.
    await expect(page.getByText("Carregando…")).toHaveCount(0);

    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const problems = result.violations.map((v) => ({
      regra: v.id,
      problema: v.help,
      onde: v.nodes.map((node) => node.target.join(" ")),
    }));
    expect(problems).toEqual([]);
  });
}
