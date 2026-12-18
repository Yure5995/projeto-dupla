import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SpacesService } from "../src/spaces/spaces.service";
import { startTestApp } from "./support/test-app";
import type { TestApp, TestUser } from "./support/test-app";

// Importação de extrato (M3-16, RF-LAN-03, RF-LAN-05, RNF-SEG-23): enviar, prévia e confirmar.

const OFX = `OFXHEADER:100
DATA:OFXSGML
VERSION:102

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKTRANLIST>
<STMTTRN>
<DTPOSTED>20261205
<TRNAMT>-45.90
<FITID>2026120500001
<MEMO>MERCADO BOM PRECO
</STMTTRN>
<STMTTRN>
<DTPOSTED>20261210
<TRNAMT>3500,00
<FITID>2026121000002
<NAME>SALARIO
</STMTTRN>
<STMTTRN>
<DTPOSTED>sem data
<TRNAMT>-1,00
<FITID>2026121000003
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
`;

// Duas compras iguais no mesmo dia são duas compras.
const CSV = `Data;Descrição;Valor
01/12/2026;Padaria;-12,50
01/12/2026;Padaria;-12,50
02/12/2026;Pix recebido;200,00
`;

const CSV_COLUMNS = { dateColumn: "0", descriptionColumn: "1", amountColumn: "2" };

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => {
  await t.close();
});

async function personWithAccount(label: string) {
  const user = await t.signIn(label);
  const account = await user
    .post("/v1/accounts")
    .send({ kind: "checking", name: "Conta", openingBalance: 0 });
  expect(account.status).toBe(201);
  return { user, accountId: account.body.id as string };
}

function upload(
  user: TestUser,
  accountId: string,
  content: string | Buffer,
  fields: Record<string, string> = {},
  filename = "extrato.ofx",
) {
  let req = user.post("/v1/imports").field("accountId", accountId);
  for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
  return req.attach("file", Buffer.isBuffer(content) ? content : Buffer.from(content), filename);
}

const entriesOf = async (user: TestUser, accountId: string) =>
  (await user.get(`/v1/entries?accountId=${accountId}`)).body.items as {
    kind: string;
    amount: number;
    date: string;
    description: string | null;
  }[];

describe("importação de extrato", () => {
  it("OFX: prévia sem criar nada, confirma, e o mesmo extrato não entra de novo", async () => {
    const { user, accountId } = await personWithAccount("ofx");
    const before = (await entriesOf(user, accountId)).length;

    const preview = await upload(user, accountId, OFX);
    expect(preview.status).toBe(201);
    expect(preview.body).toMatchObject({
      accountId,
      format: "ofx",
      status: "preview",
      version: 1,
      summary: { lines: 2, duplicates: 0, income: 350_000, expense: 4_590 },
    });
    expect(preview.body.lines).toEqual([
      {
        number: 1,
        date: "2026-12-05",
        amount: -4_590,
        description: "MERCADO BOM PRECO",
        duplicate: false,
        suggestion: null,
      },
      {
        number: 2,
        date: "2026-12-10",
        amount: 350_000,
        description: "SALARIO",
        duplicate: false,
        suggestion: null,
      },
    ]);
    expect(preview.body.skipped).toEqual([
      { position: 3, reason: "invalid_date", message: "A data não foi entendida." },
    ]);
    // A impressão digital não sai da API.
    expect(JSON.stringify(preview.body)).not.toContain("fingerprint");
    expect(await entriesOf(user, accountId)).toHaveLength(before);

    const again = await user.get(`/v1/imports/${preview.body.id as string}`);
    expect(again.status).toBe(200);
    expect(again.body.lines).toEqual(preview.body.lines);

    const confirm = await user
      .post(`/v1/imports/${preview.body.id as string}/confirm`)
      .send({ version: 1 });
    expect(confirm.status).toBe(200);
    expect(confirm.body).toMatchObject({ created: 2, duplicates: 0, excluded: 0 });
    expect(confirm.body.import).toMatchObject({ status: "confirmed", version: 2 });

    const entries = await entriesOf(user, accountId);
    expect(entries).toHaveLength(before + 2);
    expect(entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "expense",
          amount: 4_590,
          date: "2026-12-05",
          description: "MERCADO BOM PRECO",
        }),
        expect.objectContaining({
          kind: "income",
          amount: 350_000,
          date: "2026-12-10",
          description: "SALARIO",
        }),
      ]),
    );

    // O mesmo arquivo de novo: tudo marcado como repetido, nada novo entra (RF-LAN-05).
    const second = await upload(user, accountId, OFX);
    expect(second.status).toBe(201);
    expect(second.body.summary).toEqual({ lines: 0, duplicates: 2, income: 0, expense: 0 });
    expect(second.body.lines.every((l: { duplicate: boolean }) => l.duplicate)).toBe(true);
    const confirmSecond = await user
      .post(`/v1/imports/${second.body.id as string}/confirm`)
      .send({ version: 1 });
    expect(confirmSecond.body).toMatchObject({ created: 0, duplicates: 2 });
    expect(await entriesOf(user, accountId)).toHaveLength(before + 2);
  });

  it("CSV: pede as colunas, mantém compras iguais no mesmo dia e deixa de fora as desmarcadas", async () => {
    const { user, accountId } = await personWithAccount("csv");

    const noColumns = await upload(user, accountId, CSV, {}, "extrato.csv");
    expect(noColumns.status).toBe(400);
    expect(noColumns.body.code).toBe("csv_needs_columns");

    const preview = await upload(user, accountId, CSV, CSV_COLUMNS, "extrato.csv");
    expect(preview.status).toBe(201);
    expect(preview.body.format).toBe("csv");
    expect(preview.body.summary).toEqual({
      lines: 3,
      duplicates: 0,
      income: 20_000,
      expense: 2_500,
    });

    const confirm = await user
      .post(`/v1/imports/${preview.body.id as string}/confirm`)
      .send({ version: 1, exclude: [3] });
    expect(confirm.body).toMatchObject({ created: 2, duplicates: 0, excluded: 1 });
    const padaria = (await entriesOf(user, accountId)).filter((e) => e.description === "Padaria");
    expect(padaria).toHaveLength(2);

    // De novo: as duas da padaria já entraram; o Pix, que ficou de fora, agora entra.
    const second = await upload(user, accountId, CSV, CSV_COLUMNS, "extrato.csv");
    expect(second.body.summary).toEqual({ lines: 1, duplicates: 2, income: 20_000, expense: 0 });
    const confirmSecond = await user
      .post(`/v1/imports/${second.body.id as string}/confirm`)
      .send({ version: 1 });
    expect(confirmSecond.body).toMatchObject({ created: 1, duplicates: 2 });
  });

  it("confere o conteúdo, não o nome, e recusa arquivo grande demais (RNF-SEG-23)", async () => {
    const { user, accountId } = await personWithAccount("conteudo");

    // Nome de OFX, conteúdo binário.
    const binary = await upload(user, accountId, Buffer.from([0x25, 0x50, 0x44, 0x46, 0x00, 0x01]));
    expect(binary.status).toBe(400);
    expect(binary.body.code).toBe("statement_not_text");

    // Nome de CSV, conteúdo de OFX: vale o conteúdo.
    const renamed = await upload(user, accountId, OFX, {}, "extrato.csv");
    expect(renamed.status).toBe(201);
    expect(renamed.body.format).toBe("ofx");

    const unsafe = await upload(user, accountId, `<!DOCTYPE x [<!ENTITY a "b">]>\n<OFX></OFX>`);
    expect(unsafe.status).toBe(400);
    expect(unsafe.body.code).toBe("statement_unsafe_xml");

    const big = await upload(user, accountId, Buffer.alloc(10 * 1024 * 1024 + 1, "a"));
    expect(big.status).toBe(413);

    const missing = await user.post("/v1/imports").field("accountId", accountId);
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe("file_missing");

    const nothing = await upload(user, accountId, "a;b;c\nx;y;z\n", CSV_COLUMNS, "x.csv");
    expect(nothing.status).toBe(400);
    expect(nothing.body.code).toBe("nothing_to_import");
  });

  it("recusa cartão e conta arquivada", async () => {
    const { user, accountId } = await personWithAccount("conta");
    const spaceId = await t.app.get(SpacesService).personalSpaceId(user.id);
    const card = await t.prisma.account.create({
      data: { spaceId, kind: "credit_card", name: "Cartão" },
    });
    const onCard = await upload(user, card.id, OFX);
    expect(onCard.status).toBe(400);
    expect(onCard.body.code).toBe("card_not_importable");

    await t.prisma.account.update({ where: { id: accountId }, data: { archivedAt: new Date() } });
    const archived = await upload(user, accountId, OFX);
    expect(archived.status).toBe(400);
    expect(archived.body.code).toBe("account_archived");
  });

  it("confirmar duas vezes, com versão velha ou depois de vencer não cria nada", async () => {
    const { user, accountId } = await personWithAccount("versao");
    const before = (await entriesOf(user, accountId)).length;
    const preview = await upload(user, accountId, OFX);
    const id = preview.body.id as string;

    const stale = await user.post(`/v1/imports/${id}/confirm`).send({ version: 7 });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("version_conflict");

    expect((await user.post(`/v1/imports/${id}/confirm`).send({ version: 1 })).status).toBe(200);
    const twice = await user.post(`/v1/imports/${id}/confirm`).send({ version: 2 });
    expect(twice.status).toBe(409);
    expect(twice.body.code).toBe("import_confirmed");

    const old = await upload(user, accountId, CSV, CSV_COLUMNS, "extrato.csv");
    const oldId = old.body.id as string;
    await t.prisma.statementImport.update({
      where: { id: oldId },
      data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const late = await user.post(`/v1/imports/${oldId}/confirm`).send({ version: 1 });
    expect(late.status).toBe(409);
    expect(late.body.code).toBe("import_expired");
    expect(await entriesOf(user, accountId)).toHaveLength(before + 2);

    // A prévia vencida some quando entra uma nova.
    await upload(user, accountId, OFX);
    expect(await t.prisma.statementImport.count({ where: { id: oldId } })).toBe(0);
  });

  it("conta o uso sem dizer quem nem o que tinha no extrato", async () => {
    const { user, accountId } = await personWithAccount("uso");
    const preview = await upload(user, accountId, OFX);
    await user.post(`/v1/imports/${preview.body.id as string}/confirm`).send({ version: 1 });
    const [event] = await t.prisma.usageEvent.findMany({
      where: { name: "statement_imported" },
      orderBy: { id: "desc" },
      take: 1,
    });
    expect(event?.properties).toEqual({
      format: "ofx",
      created: 2,
      duplicates: 0,
      excluded: 0,
      categorized: 0,
      corrected: 0,
    });
  });

  it("sugere a categoria pela regra ou pelo que a pessoa já usou, e aceita a correção (RF-LAN-04)", async () => {
    const { user, accountId } = await personWithAccount("sugestao");
    const category = async (name: string, kind: "expense" | "income") => {
      const res = await user.post("/v1/categories").send({ name, kind });
      expect(res.status).toBe(201);
      return res.body.id as string;
    };
    const food = await category("Comida fora", "expense");
    const market = await category("Mercado", "expense");
    const salary = await category("Salário fixo", "income");

    // Regra para "mercado" e um salário já lançado à mão com a mesma descrição.
    expect(
      (await user.post("/v1/category-rules").send({ pattern: "Mercado", categoryId: market }))
        .status,
    ).toBe(201);
    const manual = await user.post("/v1/entries").send({
      kind: "income",
      amount: 100_000,
      date: "2026-11-10",
      accountId,
      categoryId: salary,
      description: "SALARIO",
    });
    expect(manual.status).toBe(201);
    // Regra de entrada não vale para gasto: a categoria precisa ser do mesmo tipo da linha.
    await user.post("/v1/category-rules").send({ pattern: "salario", categoryId: food });

    const preview = await upload(user, accountId, OFX);
    expect(preview.body.lines.map((l: { suggestion: unknown }) => l.suggestion)).toEqual([
      { categoryId: market, source: "rule" },
      { categoryId: salary, source: "history" },
    ]);

    // A pessoa corrige o mercado para "Comida fora" e deixa o salário como sugerido.
    const confirm = await user
      .post(`/v1/imports/${preview.body.id as string}/confirm`)
      .send({ version: 1, categories: [{ number: 1, categoryId: food }] });
    expect(confirm.status).toBe(200);
    expect(confirm.body).toMatchObject({ created: 2, categorized: 2, corrected: 1 });
    expect(confirm.body.import.lines[0].suggestion).toBeNull();

    const items = (await user.get(`/v1/entries?accountId=${accountId}`)).body.items as {
      description: string | null;
      categoryId: string | null;
      date: string;
    }[];
    const byDescription = (d: string) => items.filter((e) => e.description === d);
    expect(byDescription("MERCADO BOM PRECO")[0]?.categoryId).toBe(food);
    expect(byDescription("SALARIO").map((e) => e.categoryId)).toEqual([salary, salary]);
  });

  it("correção com categoria de outro tipo não cria nada", async () => {
    const { user, accountId } = await personWithAccount("tipo");
    const income = await user.post("/v1/categories").send({ name: "Bico", kind: "income" });
    const preview = await upload(user, accountId, OFX);
    const before = (await entriesOf(user, accountId)).length;
    const confirm = await user
      .post(`/v1/imports/${preview.body.id as string}/confirm`)
      .send({ version: 1, categories: [{ number: 1, categoryId: income.body.id as string }] });
    expect(confirm.status).toBe(400);
    expect(confirm.body.code).toBe("category_kind_mismatch");
    expect(await entriesOf(user, accountId)).toHaveLength(before);
    expect((await user.get(`/v1/imports/${preview.body.id as string}`)).body.status).toBe(
      "preview",
    );
  });
});
