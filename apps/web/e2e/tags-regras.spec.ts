import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { normalizePattern } from "../src/tags-rules/client";

// Tela de tags e regras de categoria (M3-31, RF-LAN-09 e 11) com os dados de exemplo da web.
// As regras de verdade (nome repetido, versão, outro usuário) têm testes na API do M3-17 e do M3-19.

const tagsList = (page: Page) =>
  page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "Tags", exact: true }) })
    .getByRole("listitem");

test.beforeEach(async ({ page }) => {
  await page.goto("/tags-e-regras");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});

test("a tela de categorias leva para tags e regras", async ({ page }) => {
  await page.goto("/categorias");
  await page.getByRole("link", { name: "Organizar tags e regras de categoria" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tags e regras" })).toBeVisible();
});

test("renomear uma tag", async ({ page }) => {
  await page.getByRole("button", { name: "Renomear a tag Reforma" }).click();
  const form = page.getByRole("form", { name: "Renomear Reforma" });
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Você ainda não mudou nada.");

  await form.getByLabel("Nome da tag").fill("viagem PRAIA");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(form.getByRole("alert")).toHaveText("Já existe uma tag com esse nome.");

  await form.getByLabel("Nome da tag").fill("  Reforma   da cozinha ");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("status")).toHaveText("A tag agora se chama Reforma da cozinha.");
  await expect(tagsList(page).filter({ hasText: "Reforma da cozinha" })).toContainText(
    "4 lançamentos",
  );
});

test("apagar uma tag diz de quantos lançamentos ela sai", async ({ page }) => {
  await page.getByRole("button", { name: "Apagar a tag Reforma" }).click();
  const confirm = page.getByRole("group", { name: "Apagar a tag Reforma?" });
  await expect(confirm).toContainText("Ela sai de 4 lançamentos. Os lançamentos continuam iguais.");
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(tagsList(page)).toHaveCount(3);

  await page.getByRole("button", { name: "Apagar a tag Reforma" }).click();
  await confirm.getByRole("button", { name: "Sim, apagar" }).click();
  await expect(page.getByRole("status")).toHaveText("A tag Reforma foi apagada.");
  await expect(tagsList(page)).toHaveCount(2);
});

test("mudar o texto e a categoria de uma regra", async ({ page }) => {
  await expect(page.getByText("vai para Restaurantes")).toBeVisible();
  await page.getByRole("button", { name: "Editar a regra “ifood”" }).click();
  const form = page.getByRole("form", { name: "Editar a regra “ifood”" });
  await form.getByLabel("Texto na descrição").fill("PAG*iFood Café");
  await expect(form.getByText("Vai ficar assim: “pag ifood cafe”")).toBeVisible();
  await form.getByLabel("Categoria").selectOption({ label: "Alimentação › Mercado" });
  await form.getByRole("button", { name: "Salvar" }).click();

  await expect(page.getByRole("status")).toHaveText("Regra “pag ifood cafe” salva.");
  await expect(page.getByText("Tem “pag ifood cafe”")).toBeVisible();
  await expect(page.getByText("vai para Mercado")).toBeVisible();
});

test("a regra explica o que falta e não repete outra", async ({ page }) => {
  await page.getByRole("button", { name: "Editar a regra “ifood”" }).click();
  const form = page.getByRole("form", { name: "Editar a regra “ifood”" });
  const alert = form.getByRole("alert");
  await form.getByLabel("Texto na descrição").fill("!");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(alert).toHaveText("Escreva pelo menos 2 letras ou números.");

  await form.getByLabel("Texto na descrição").fill("Posto");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(alert).toHaveText(
    "Já existe uma regra com esse texto. Mude a categoria dela em vez de criar outra.",
  );
});

test("apagar uma regra pede confirmação", async ({ page }) => {
  await page.getByRole("button", { name: "Apagar a regra “posto”" }).click();
  const confirm = page.getByRole("group", { name: "Apagar a regra “posto”?" });
  await confirm.getByRole("button", { name: "Sim, apagar" }).click();
  await expect(page.getByRole("status")).toHaveText("A regra “posto” foi apagada.");
  await expect(page.getByText("Tem “posto”")).toHaveCount(0);
});

test("os formulários abertos não têm falha de acessibilidade", async ({ page }) => {
  const check = async () =>
    (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze()
    ).violations.map((v) => v.id);
  await page.getByRole("button", { name: "Renomear a tag Reforma" }).click();
  await page.getByRole("button", { name: "Apagar a regra “ifood”" }).click();
  expect(await check()).toEqual([]);
  await page.getByRole("button", { name: "Editar a regra “posto”" }).click();
  expect(await check()).toEqual([]);
});

test("o texto da regra fica igual ao que a API guarda", () => {
  expect(normalizePattern("  PAG*iFood  São Paulo ")).toBe("pag ifood sao paulo");
  expect(normalizePattern("a".repeat(70))).toHaveLength(60);
});
