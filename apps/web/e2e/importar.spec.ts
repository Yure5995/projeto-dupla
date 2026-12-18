import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { guessDateFormat, guessDecimal, sampleCsv } from "../src/imports/csv-preview";

// Importação de extrato (M3-18, RF-LAN-03, 04, 05 e 11) com os dados de exemplo da web: o arquivo não é lido
// de verdade, e a prévia tem sempre as mesmas 4 linhas. A leitura e a gravação têm testes na API.

const csv =
  "Data;Histórico;Valor\n02/12/2026;IFOOD *RESTAURANTE;-87,90\n05/12/2026;SALARIO;3.200,00\n";
const ofx = "OFXHEADER:100\n<OFX></OFX>";

async function send(page: Page, name: string, content: string) {
  await page
    .getByLabel("Arquivo do extrato")
    .setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(content) });
  if (name.endsWith(".csv")) await expect(page.getByText("Esse arquivo é um CSV.")).toBeVisible();
  await page.getByRole("button", { name: "Ver a prévia" }).click();
}

test("importar um CSV, corrigir a categoria, criar a regra e tirar uma linha", async ({ page }) => {
  await page.goto("/importar");
  await send(page, "extrato.csv", csv);
  await expect(page.getByRole("heading", { name: "Confira antes de importar" })).toBeVisible();

  await page.getByLabel("Categoria de IFOOD *RESTAURANTE").selectOption("cat-alimentacao");
  await page.getByLabel("Usar sempre essa categoria").fill("ifood");
  await page.getByRole("button", { name: "Criar regra" }).click();
  await expect(page.getByRole("status")).toContainText("Regra criada.");
  await expect(page.getByLabel("Categoria de IFOOD *LANCHONETE")).toHaveValue("cat-alimentacao");

  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await page.getByLabel("Importar SALARIO").uncheck();
  await page.getByRole("button", { name: "Importar 3 lançamentos" }).click();
  await expect(page.getByText("3 lançamentos entraram.")).toBeVisible();
  await expect(page.getByText("1 ficou de fora porque você desmarcou.")).toBeVisible();
});

test("o mesmo extrato de novo não entra duas vezes", async ({ page }) => {
  await page.goto("/importar");
  await send(page, "extrato.ofx", ofx);
  await page.getByRole("button", { name: "Importar 4 lançamentos" }).click();
  await page.getByRole("button", { name: "Importar outro extrato" }).click();
  await send(page, "extrato.ofx", ofx);
  await expect(page.getByText("Tudo deste extrato já entrou nesta conta.")).toBeVisible();
  await expect(page.getByText("4 linhas repetidas ficam de fora")).toBeVisible();
});

test("enviar sem arquivo explica o que falta", async ({ page }) => {
  await page.goto("/importar");
  await page.getByRole("button", { name: "Ver a prévia" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("Escolha o arquivo do extrato.");
});

test("a tela de colunas do CSV não tem falha de acessibilidade", async ({ page }) => {
  await page.goto("/importar");
  await page
    .getByLabel("Arquivo do extrato")
    .setInputFiles({ name: "extrato.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByRole("combobox", { name: "Data", exact: true })).toHaveValue("0");
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

// O palpite das colunas, com formatos comuns de banco (dados inventados).
test("palpite: ponto e vírgula, com linhas de título antes da tabela", () => {
  const sample = sampleCsv(
    "Extrato conta corrente\nPeríodo;01/12/2026 a 31/12/2026\n\nData;Documento;Histórico;Valor;Saldo\n" +
      '03/12/2026;000123;"MERCADO; CENTRO";-1.214,35;500,00\n',
  );
  expect(sample.guess).toEqual({
    dateColumn: 0,
    amountColumn: 3,
    descriptionColumn: 2,
    hasHeader: true,
    delimiter: ";",
  });
  expect(sample.header?.[3]).toBe("Valor");
  expect(guessDecimal(sample.rows, 3)).toBe(",");
});

test("palpite: vírgula, centavos com ponto e data no formato americano", () => {
  const sample = sampleCsv("12/05/2026,-87.90,Padaria\n12/31/2026,1000.00,Pix recebido\n");
  expect(sample.guess).toEqual({
    dateColumn: 0,
    amountColumn: 1,
    descriptionColumn: 2,
    hasHeader: false,
    delimiter: ",",
  });
  expect(guessDateFormat(sample.rows, 0)).toBe("mdy");
  expect(guessDecimal(sample.rows, 1)).toBe(".");
});
