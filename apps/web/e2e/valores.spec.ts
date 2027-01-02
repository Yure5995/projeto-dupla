import { expect, test } from "@playwright/test";
import { parseBalance } from "../src/accounts/money";
import {
  parseCents,
  parseQuantity,
  parseReais,
  parseSearch,
  quantityToInput,
} from "../src/entries/money";

// Valor digitado com ponto (#338): "45.90" já foi gravado como R$ 4.590,00.

test("lê ponto, vírgula e milhar sem multiplicar o valor", () => {
  const cases: [string, number | null][] = [
    ["45.90", 4590],
    ["45,90", 4590],
    ["45.9", 4590],
    ["R$ 45.90", 4590],
    ["1.234,56", 123456],
    ["1.234", 123400],
    ["1.234.567,8", 123456780],
    ["1.200,50", 120050],
    ["1200,5", 120050],
    ["1234.56", 123456],
    ["1,234.56", null],
    ["1.23.456", null],
    ["12.3456", null],
    ["45.", null],
    [".90", null],
    ["-5", null],
    ["", null],
  ];
  for (const [typed, cents] of cases) {
    expect(parseReais(typed), typed).toBe(cents);
    expect(parseCents(typed), typed).toBe(cents);
  }
  expect(parseReais("0.00")).toBe(0);
  expect(parseCents("0.00")).toBeNull();
});

test("saldo e busca seguem a mesma regra", () => {
  expect(parseBalance("-45.90")).toBe(-4590);
  expect(parseBalance("R$ 1.234")).toBe(123400);
  expect(parseBalance("45.90", true)).toBe(-4590);
  expect(parseSearch("45.90")).toEqual({ amountMin: 4590, amountMax: 4590 });
  expect(parseSearch("1.234")).toEqual({ amountMin: 123400, amountMax: 123499 });
});

test("lançamento com ponto vai para a lista com o valor certo", async ({ page }) => {
  await page.goto("/lancamentos/novo");
  await expect(page.getByText("Carregando…")).toHaveCount(0);
  const form = page.locator("form").filter({ has: page.getByLabel("Descrição (opcional)") });
  await form.getByLabel("Valor (R$)").fill("45.90");
  await form.getByLabel("Descrição (opcional)").fill("Teste do ponto");
  await form.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Lançamento salvo.")).toBeVisible();
  await page.getByRole("link", { name: "Ver lançamentos" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Teste do ponto" })).toContainText(
    /R\$\s45,90/,
  );
});

test("compra no cartão com ponto entra na fatura com o valor certo", async ({ page }) => {
  await page.goto("/cartoes");
  await page.getByLabel("Nome do cartão").fill("Teste");
  await page.getByLabel("Limite em reais").fill("1500.50");
  await page.getByLabel("Dia do fechamento").fill("5");
  await page.getByLabel("Dia do vencimento").fill("12");
  await page.getByRole("button", { name: "Cadastrar cartão" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Teste" })).toContainText("1.500,50");
  await page.getByRole("button", { name: "Ver faturas" }).click();
  await page.getByLabel("Valor total em reais").fill("12.50");
  await page.getByRole("button", { name: "Lançar compra" }).click();
  await expect(page.getByText("Compra lançada nas faturas.")).toBeVisible();
  await expect(page.locator(".invoice-limit")).toContainText(/R\$\s12,50/);
});

test("quantidade do item aceita peso e não confunde ponto com milhar (#441)", () => {
  const cases: [string, number | null][] = [
    ["2", 2_000],
    [" 0,532 ", 532],
    ["0.532", 532],
    ["1.5", 1_500],
    ["1,5", 1_500],
    ["9999,999", 9_999_999],
    // Um quilo e meio ou mil e quinhentos? A tela pede de novo, em vez de adivinhar.
    ["1.500", null],
    ["0", null],
    ["0,0001", null],
    ["-1", null],
    ["dois", null],
    ["", null],
  ];
  for (const [typed, milli] of cases) expect(parseQuantity(typed), typed).toBe(milli);
  for (const [milli, shown] of [
    [2_000, "2"],
    [532, "0,532"],
    [1_500, "1,5"],
    [10_050, "10,05"],
  ] as const)
    expect(quantityToInput(milli)).toBe(shown);
});
