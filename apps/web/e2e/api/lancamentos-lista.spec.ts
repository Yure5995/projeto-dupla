import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

// Lista de lançamentos com as respostas da API trocadas (#339, #340, #341): compra no cartão, edição por
// cima da lista e o que aparece enquanto o mês carrega ou falha. Mora aqui porque só nesta configuração a
// web chama a API; as respostas são daqui mesmo.

const cardId = "11111111-1111-4111-8111-111111111111";
const accountId = "22222222-2222-4222-8222-222222222222";

const entry = (id: string, description: string, date: string, more: object = {}) => ({
  id,
  kind: "expense",
  date,
  amount: 4590,
  accountId,
  toAccountId: null,
  recurrenceId: null,
  movements: [{ accountId, amount: -4590 }],
  categoryId: null,
  categories: [],
  tagIds: [],
  description,
  notes: null,
  paid: true,
  dueOn: null,
  deleted: false,
  version: 1,
  ...more,
});

const card = {
  id: cardId,
  name: "Cartão azul",
  creditLimit: 500_000,
  closingDay: 5,
  dueDay: 12,
  archived: false,
  version: 1,
};

const invoices = { cardId, creditLimit: 500_000, used: 4590, available: 495_410, invoices: [] };

/** `entries` responde `/entries`; o resto tem resposta fixa. */
async function mockApi(page: Page, entries: (route: Route, url: URL) => Promise<void>) {
  await page.clock.setFixedTime(new Date("2026-12-18T15:00:00Z"));
  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace("/api/v1", "");
    if (path.startsWith("/entries")) return entries(route, url);
    if (path === "/accounts")
      return route.fulfill({ json: { items: [{ id: accountId, name: "Conta corrente" }] } });
    // Conta com CPF: sem ele, o aviso do M2-24 fica no lugar da lista.
    if (path === "/me/profile")
      return route.fulfill({ json: { name: null, city: null, maskedCpf: "***.982.247-**" } });
    if (path === "/cards") return route.fulfill({ json: { items: [card] } });
    if (path === `/cards/${cardId}/invoices`) return route.fulfill({ json: invoices });
    return route.fulfill({ json: { items: [] } });
  });
}

const item = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("compra no cartão mostra o nome dele e leva para a fatura, sem Editar", async ({ page }) => {
  await mockApi(page, (route) =>
    route.fulfill({
      json: {
        items: [
          entry("e1", "Farmácia", "2026-12-10", {
            accountId: cardId,
            installmentNumber: 2,
            installmentCount: 10,
          }),
          entry("e2", "Padaria", "2026-12-09"),
        ],
        nextCursor: null,
      },
    }),
  );
  await page.goto("/lancamentos");
  await expect(item(page, "Farmácia")).toContainText("Cartão azul · parcela 2 de 10");
  await expect(item(page, "Padaria")).toContainText("Conta corrente");
  await expect(item(page, "Padaria")).not.toContainText("parcela");

  await item(page, "Padaria").getByRole("button").click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Editar" })).toBeVisible();
  await page.keyboard.press("Escape");

  await item(page, "Farmácia").getByRole("button").click();
  const actions = page.getByRole("dialog", { name: "Farmácia" });
  await expect(actions).toContainText("parcela 2 de 10");
  await expect(actions.getByRole("button", { name: "Editar" })).toHaveCount(0);
  await actions.getByRole("link", { name: "Ver na fatura" }).click();
  await expect(page.getByRole("heading", { name: "Faturas do Cartão azul" })).toBeInViewport();
  await expect(page.locator("#faturas")).toBeFocused();
});

test("editar abre na tela com o foco no título e devolve o foco ao item", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  let saved = entry("e0", "Compra 0", "2026-12-10");
  const rest = Array.from({ length: 12 }, (_, i) =>
    entry(`e${i + 1}`, `Compra ${i + 1}`, "2026-12-09"),
  );
  await mockApi(page, (route) => {
    if (route.request().method() === "PATCH") {
      saved = { ...saved, ...route.request().postDataJSON(), version: 2 };
      return route.fulfill({ json: saved });
    }
    return route.fulfill({ json: { items: [saved, ...rest], nextCursor: null } });
  });
  await page.goto("/lancamentos");
  const row = item(page, "Compra 0").getByRole("button");
  const edit = async () => {
    await row.click();
    await page.getByRole("dialog").getByRole("button", { name: "Editar" }).click();
  };
  await edit();

  const dialog = page.getByRole("dialog", { name: "Editar lançamento" });
  const title = dialog.getByRole("heading", { name: "Editar lançamento" });
  await expect(title).toBeInViewport();
  await expect(title).toBeFocused();
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toBeFocused();

  await edit();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(row).toBeFocused();

  await edit();
  await dialog.getByLabel("Valor (R$)").fill("50");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento atualizado.")).toBeVisible();
  await expect(item(page, "Compra 0")).toContainText("50,00");
  await expect(row).toBeFocused();
});

test("o erro some quando a carga seguinte dá certo", async ({ page }) => {
  let fail = true;
  await mockApi(page, (route) =>
    fail
      ? route.fulfill({ status: 500, json: { message: "Falha de teste." } })
      : route.fulfill({
          json: { items: [entry("e1", "Padaria", "2026-12-09")], nextCursor: null },
        }),
  );
  await page.goto("/lancamentos");
  const error = page.getByText("Falha de teste.");
  await expect(error).toBeVisible();
  await page.getByRole("button", { name: /Mês anterior/ }).click();
  await expect(error).toBeVisible();

  fail = false;
  await page.getByRole("button", { name: "Tentar de novo" }).click();
  await expect(item(page, "Padaria")).toBeVisible();
  await expect(error).toHaveCount(0);
});

test("trocar de mês não deixa a lista antiga sob o mês novo", async ({ page }) => {
  let release = () => {};
  const slow = new Promise<void>((resolve) => (release = resolve));
  await mockApi(page, async (route, url) => {
    const december = url.searchParams.get("from") === "2026-12-01";
    if (!december) await slow;
    await route.fulfill({
      json: {
        items: december
          ? [entry("e1", "Padaria", "2026-12-09")]
          : [entry("e2", "Mercado de novembro", "2026-11-09")],
        nextCursor: null,
      },
    });
  });
  await page.goto("/lancamentos");
  await expect(item(page, "Padaria")).toBeVisible();

  await page.getByRole("button", { name: /Mês anterior/ }).click();
  await expect(page.getByText("novembro de 2026", { exact: true })).toBeVisible();
  await expect(item(page, "Padaria")).toHaveCount(0);
  await expect(page.getByText("Carregando…")).toBeVisible();

  release();
  await expect(item(page, "Mercado de novembro")).toBeVisible();
  await expect(page.getByText("Carregando…")).toHaveCount(0);
});
