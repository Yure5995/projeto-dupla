import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { entriesCsv, formatCents, formatDate, textCell } from "../src/entries/entries-export";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Exportar os lançamentos em CSV (M3-20, RF-LAN-12, RNF-SEG-24). "Outro usuário não acessa" fica no
// ownership.test.ts.

const HEADER = "Data;Tipo;Valor;Conta;Conta de destino;Categoria;Descrição;Situação;Vencimento";
const BOM = String.fromCharCode(0xfeff);

describe("célula do CSV contra fórmula maliciosa (RNF-SEG-24)", () => {
  it.each([
    ["=HYPERLINK(1)", "'=HYPERLINK(1)"],
    ["+5", "'+5"],
    ["-2+3", "'-2+3"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\tsoma", "'\tsoma"],
    ["\rsoma", '"\'\rsoma"'],
    ["=1;2", '"\'=1;2"'],
  ])("%j vira %j", (value, cell) => {
    expect(textCell(value)).toBe(cell);
  });

  it("texto comum fica igual; aspas, ponto e vírgula e quebra de linha vão entre aspas", () => {
    expect(textCell("Mercado")).toBe("Mercado");
    expect(textCell("a = b")).toBe("a = b");
    expect(textCell('Loja "X"')).toBe('"Loja ""X"""');
    expect(textCell("a;b")).toBe('"a;b"');
    expect(textCell("duas\nlinhas")).toBe('"duas\nlinhas"');
    expect(textCell(null)).toBe("");
  });

  it("entrada fala em receber, e o gasto em pagar", () => {
    const base = {
      date: "2026-12-05",
      amount: 300000,
      account: "Banco",
      toAccount: null,
      category: null,
      description: null,
      dueOn: null,
    };
    const lines = entriesCsv([
      { ...base, kind: "income", paid: false },
      { ...base, kind: "income", paid: true },
      { ...base, kind: "expense", amount: -100, paid: false },
      { ...base, kind: "expense", amount: -100, paid: true },
    ]).split("\r\n");
    expect(lines.slice(1, 5).map((line) => line.split(";")[7])).toEqual([
      "A receber",
      "Recebido",
      "A pagar",
      "Pago",
    ]);
  });

  it("valor e data no formato que a planilha em português lê", () => {
    expect(formatCents(-4590)).toBe("-45,90");
    expect(formatCents(123456789)).toBe("1234567,89");
    expect(formatCents(5)).toBe("0,05");
    expect(formatDate("2026-12-05")).toBe("05/12/2026");
  });

  it("monta o arquivo com BOM, cabeçalho e CRLF", () => {
    const csv = entriesCsv([
      {
        date: "2026-12-05",
        kind: "expense",
        amount: -4590,
        account: "Banco",
        toAccount: null,
        category: "Mercado",
        description: "=cmd",
        paid: false,
        dueOn: "2026-12-10",
      },
    ]);
    expect(csv).toBe(
      `${BOM}${HEADER}\r\n05/12/2026;Gasto;-45,90;Banco;;Mercado;'=cmd;A pagar;10/12/2026\r\n`,
    );
  });
});

describe("GET /v1/entries/export", () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  async function setup() {
    const user = await t.signIn("ana");
    const bank = await user.post("/v1/accounts").send({
      kind: "checking",
      name: "Banco",
      openingBalance: 100_000,
      openingDate: "2026-11-01",
    });
    const savings = await user
      .post("/v1/accounts")
      .send({ kind: "savings", name: "+Poupança", openingBalance: 0, openingDate: "2026-11-01" });
    expect(bank.status).toBe(201);
    expect(savings.status).toBe(201);
    const categories = (await user.get("/v1/categories")).body.items as {
      id: string;
      name: string;
      systemKey: string | null;
      children: { id: string; name: string; systemKey: string | null }[];
    }[];
    const food = categories.flatMap((c) => [c, ...c.children]).find((c) => c.systemKey === "food")!;
    return { user, bankId: bank.body.id as string, savingsId: savings.body.id as string, food };
  }

  it("baixa os lançamentos do mais antigo para o mais novo, sem os da lixeira e sem as observações", async () => {
    const { user, bankId, savingsId, food } = await setup();
    const expense = await user.post("/v1/entries").send({
      kind: "expense",
      amount: 4_590,
      date: "2026-12-05",
      accountId: bankId,
      categoryId: food.id,
      description: '=HYPERLINK("http://x","clique")',
      notes: "observação secreta",
    });
    expect(expense.status).toBe(201);
    const income = await user.post("/v1/entries").send({
      kind: "income",
      amount: 350_000,
      date: "2026-12-01",
      accountId: bankId,
      description: "Salário; dezembro",
    });
    expect(income.status).toBe(201);
    const bill = await user.post("/v1/entries").send({
      kind: "expense",
      amount: 12_000,
      date: "2026-12-02",
      accountId: bankId,
      paid: false,
      dueOn: "2026-12-20",
    });
    expect(bill.status).toBe(201);
    const transfer = await user
      .post("/v1/transfers")
      .send({ fromAccountId: bankId, toAccountId: savingsId, amount: 50_000, date: "2026-12-06" });
    expect(transfer.status).toBe(201);
    const trashed = await user.post("/v1/entries").send({
      kind: "expense",
      amount: 100,
      date: "2026-12-03",
      accountId: bankId,
      description: "apagado",
    });
    expect((await user.del(`/v1/entries/${trashed.body.id}`)).status).toBe(204);

    const res = await user.get("/v1/entries/export");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(res.headers["content-disposition"]).toMatch(
      /^attachment; filename="rumo-lancamentos-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.text).toBe(
      [
        `${BOM}${HEADER}`,
        "01/11/2026;Saldo inicial;1000,00;Banco;;;;Pago;",
        '01/12/2026;Entrada;3500,00;Banco;;;"Salário; dezembro";Recebido;',
        "02/12/2026;Gasto;-120,00;Banco;;;;A pagar;20/12/2026",
        `05/12/2026;Gasto;-45,90;Banco;;${food.name};"'=HYPERLINK(""http://x"",""clique"")";Pago;`,
        "06/12/2026;Transferência;500,00;Banco;'+Poupança;;;Pago;",
        "",
      ].join("\r\n"),
    );
    expect(res.text).not.toContain("observação secreta");
    expect(res.text).not.toContain("apagado");
  });

  it("filtra por período e por conta", async () => {
    const { user, bankId, savingsId } = await setup();
    await user
      .post("/v1/entries")
      .send({ kind: "expense", amount: 1_000, date: "2026-12-01", accountId: bankId });
    await user
      .post("/v1/entries")
      .send({ kind: "expense", amount: 2_000, date: "2026-12-15", accountId: bankId });
    await user
      .post("/v1/entries")
      .send({ kind: "income", amount: 3_000, date: "2026-12-10", accountId: savingsId });

    const period = await user.get("/v1/entries/export?from=2026-12-01&to=2026-12-10");
    expect(period.text.trim().split("\r\n").slice(1)).toEqual([
      "01/12/2026;Gasto;-10,00;Banco;;;;Pago;",
      "10/12/2026;Entrada;30,00;'+Poupança;;;;Recebido;",
    ]);
    const savings = await user.get(`/v1/entries/export?accountId=${savingsId}&from=2026-12-01`);
    expect(savings.text.trim().split("\r\n").slice(1)).toEqual([
      "10/12/2026;Entrada;30,00;'+Poupança;;;;Recebido;",
    ]);
  });

  it("sem lançamentos, vem só o cabeçalho; filtro inválido é recusado", async () => {
    const user = await t.signIn("ana");
    const res = await user.get("/v1/entries/export");
    expect(res.text).toBe(`${BOM}${HEADER}\r\n`);
    expect((await user.get("/v1/entries/export?from=05/12/2026")).status).toBe(400);
    expect((await user.get("/v1/entries/export?limit=10")).status).toBe(400);
  });
});
