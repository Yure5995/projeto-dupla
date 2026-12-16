import { describe, expect, it } from "vitest";

import {
  detectDelimiter,
  parseCsvAmount,
  parseCsvDate,
  readCsv,
  readCsvRows,
} from "../src/imports/csv";
import { readOfx } from "../src/imports/ofx";
import { civilDate, decodeStatement, MAX_STATEMENT_LINES } from "../src/imports/statement";

const OFX_SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>BRL
<BANKTRANLIST>
<DTSTART>20261201
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261205120000[-3:BRT]
<TRNAMT>-45.90
<FITID>2026120500001
<MEMO>COMPRA CARTAO - MERCADO BOM PRECO
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261210
<TRNAMT>3500,00
<FITID>2026121000002
<NAME>SALARIO EMPRESA X
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>
`;

const OFX_XML = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="220"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261203</DTPOSTED><TRNAMT>-12.5</TRNAMT><FITID>abc-1</FITID><NAME>P&amp;G Farmácia &#x26; cia</NAME><MEMO></MEMO></STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`;

describe("leitor de OFX (RF-LAN-03)", () => {
  it("lê OFX 1.x (SGML) de conta: data, centavos com sinal, descrição e FITID", () => {
    expect(readOfx(OFX_SGML)).toEqual({
      ok: true,
      lines: [
        {
          date: "2026-12-05",
          amount: -4590,
          description: "COMPRA CARTAO - MERCADO BOM PRECO",
          bankId: "2026120500001",
        },
        {
          date: "2026-12-10",
          amount: 350000,
          description: "SALARIO EMPRESA X",
          bankId: "2026121000002",
        },
      ],
      skipped: [],
    });
  });

  it("lê OFX 2.x (XML) de cartão, troca as entidades básicas e usa o NAME quando o MEMO vem vazio", () => {
    expect(readOfx(OFX_XML)).toEqual({
      ok: true,
      lines: [
        { date: "2026-12-03", amount: -1250, description: "P&G Farmácia & cia", bankId: "abc-1" },
      ],
      skipped: [],
    });
  });

  it("lê os bytes em Windows-1252, como muitos bancos mandam", () => {
    const bytes = new Uint8Array(
      Buffer.from(OFX_SGML.replace("MERCADO BOM PRECO", "PADARIA SÃO JOÃO"), "latin1"),
    );
    const result = readOfx(bytes);
    expect(result.ok && result.lines[0]?.description).toBe("COMPRA CARTAO - PADARIA SÃO JOÃO");
  });

  it("pula a transação com data, valor ou zero inválidos e diz qual e por quê", () => {
    const ofx = `<OFX>
<STMTTRN><DTPOSTED>20260231<TRNAMT>-1.00<FITID>a</STMTTRN>
<STMTTRN><DTPOSTED>20261201<TRNAMT>1,2,3<FITID>b</STMTTRN>
<STMTTRN><DTPOSTED>20261201<TRNAMT>0.00<FITID>c</STMTTRN>
<STMTTRN><DTPOSTED>20261201<TRNAMT>-1.001<FITID>d</STMTTRN>
<STMTTRN><DTPOSTED>20261201<TRNAMT>-7<FITID>e</STMTTRN>
</OFX>`;
    expect(readOfx(ofx)).toEqual({
      ok: true,
      lines: [{ date: "2026-12-01", amount: -700, description: null, bankId: "e" }],
      skipped: [
        { position: 1, reason: "invalid_date" },
        { position: 2, reason: "invalid_amount" },
        { position: 3, reason: "zero_amount" },
        { position: 4, reason: "invalid_amount" },
      ],
    });
  });

  it("transação sem o fechamento vai até a próxima", () => {
    const ofx =
      "<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>-1<FITID>a<STMTTRN><DTPOSTED>20261202<TRNAMT>2<FITID>b</OFX>";
    const result = readOfx(ofx);
    expect(result.ok && result.lines.map((line) => line.bankId)).toEqual(["a", "b"]);
  });

  it("recusa o que não é OFX, não tem transação ou é binário", () => {
    expect(readOfx("data;valor\n01/12/2026;10")).toEqual({ ok: false, error: "not_ofx" });
    expect(readOfx("<OFX><BANKTRANLIST></BANKTRANLIST></OFX>")).toEqual({
      ok: false,
      error: "empty",
    });
    expect(readOfx(new Uint8Array([0x3c, 0x4f, 0x46, 0x58, 0x3e, 0x00, 0x01]))).toEqual({
      ok: false,
      error: "not_text",
    });
  });
});

describe("leitor de OFX contra XML malicioso (RNF-SEG-24)", () => {
  it("recusa entidade externa (XXE)", () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE ofx [<!ENTITY x SYSTEM "file:///etc/passwd">]>
<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>-1<MEMO>&x;</STMTTRN></OFX>`;
    expect(readOfx(xxe)).toEqual({ ok: false, error: "unsafe_xml" });
  });

  it("recusa a bomba de entidades (billion laughs), mesmo com espaço ou minúscula", () => {
    const bomb = `<?xml version="1.0"?><! doctype lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><OFX>&lol2;</OFX>`;
    expect(readOfx(bomb)).toEqual({ ok: false, error: "unsafe_xml" });
    expect(readOfx(`<OFX><!entity a "b"><STMTTRN></STMTTRN></OFX>`)).toEqual({
      ok: false,
      error: "unsafe_xml",
    });
  });

  it("entidade com nome desconhecido fica como texto, sem ser expandida", () => {
    const result = readOfx(
      "<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>-1<MEMO>&lol; &#0; ok</STMTTRN></OFX>",
    );
    expect(result.ok && result.lines[0]?.description).toBe("&lol; &#0; ok");
  });

  it("recusa extrato com transações demais e responde rápido", () => {
    const one = "<STMTTRN><DTPOSTED>20261201<TRNAMT>-1";
    const started = performance.now();
    expect(readOfx(`<OFX>${one.repeat(MAX_STATEMENT_LINES + 1)}</OFX>`)).toEqual({
      ok: false,
      error: "too_many_lines",
    });
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("lê o máximo de transações sem fechamento em tempo linear", () => {
    const one = "<STMTTRN><DTPOSTED>20261201<TRNAMT>-1";
    const started = performance.now();
    const result = readOfx(`<OFX>${one.repeat(MAX_STATEMENT_LINES)}</OFX>`);
    expect(result.ok && result.lines.length).toBe(MAX_STATEMENT_LINES);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("tira caracteres de controle e corta a descrição em 140", () => {
    const memo = `A\u0007B${"x".repeat(200)}`;
    const result = readOfx(
      `<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>-1<MEMO>${memo}</STMTTRN></OFX>`,
    );
    const description = result.ok ? (result.lines[0]?.description ?? "") : "";
    expect(description.startsWith("A B")).toBe(true);
    expect(description).toHaveLength(140);
  });
});

describe("leitor de CSV (RF-LAN-03)", () => {
  const CSV = `Data;Valor;Descrição
05/12/2026;-45,90;Mercado Bom Preço
10/12/2026;"3.500,00";"Salário; empresa ""X"""
`;

  it("lê com as colunas que a pessoa escolheu e devolve as mesmas linhas do OFX", () => {
    expect(
      readCsv(CSV, { dateColumn: 0, amountColumn: 1, descriptionColumn: 2, hasHeader: true }),
    ).toEqual({
      ok: true,
      lines: [
        { date: "2026-12-05", amount: -4590, description: "Mercado Bom Preço", bankId: null },
        { date: "2026-12-10", amount: 350000, description: 'Salário; empresa "X"', bankId: null },
      ],
      skipped: [],
    });
  });

  it("colunas em outra ordem, vírgula de separador, ponto nos centavos e data ano-mês-dia", () => {
    const csv =
      'Memo,Amount,Date\r\nCoffee,-3.5,2026-12-01\r\n\r\nRefund,"1,200.00",2026-12-02 10:30\r\n';
    expect(
      readCsv(csv, {
        dateColumn: 2,
        amountColumn: 1,
        descriptionColumn: 0,
        hasHeader: true,
        dateFormat: "ymd",
        decimalSeparator: ".",
      }),
    ).toEqual({
      ok: true,
      lines: [
        { date: "2026-12-01", amount: -350, description: "Coffee", bankId: null },
        { date: "2026-12-02", amount: 120000, description: "Refund", bankId: null },
      ],
      skipped: [],
    });
  });

  it("sem coluna de descrição, a descrição fica vazia", () => {
    const result = readCsv("01/12/2026;10", { dateColumn: 0, amountColumn: 1, hasHeader: false });
    expect(result).toEqual({
      ok: true,
      lines: [{ date: "2026-12-01", amount: 1000, description: null, bankId: null }],
      skipped: [],
    });
  });

  it("pula linha ruim com o número dela no arquivo, contando quebra de linha dentro de aspas", () => {
    const csv = `data;valor;desc
01/12/2026;10;"duas
linhas"
31/02/2026;10;data que não existe
01/12/2026;dez;valor em texto
01/12/2026;0,00;zero
01/12/2026
02/12/2026;-1;ok`;
    expect(
      readCsv(csv, { dateColumn: 0, amountColumn: 1, descriptionColumn: 2, hasHeader: true }),
    ).toEqual({
      ok: true,
      lines: [
        { date: "2026-12-01", amount: 1000, description: "duas linhas", bankId: null },
        { date: "2026-12-02", amount: -100, description: "ok", bankId: null },
      ],
      skipped: [
        { position: 4, reason: "invalid_date" },
        { position: 5, reason: "invalid_amount" },
        { position: 6, reason: "zero_amount" },
        { position: 7, reason: "missing_column" },
      ],
    });
  });

  it("guarda a descrição como dado: texto que parece fórmula não é mexido aqui", () => {
    const result = readCsv('01/12/2026;-1;"=HYPERLINK(""x"")"', {
      dateColumn: 0,
      amountColumn: 1,
      descriptionColumn: 2,
      hasHeader: false,
    });
    expect(result.ok && result.lines[0]?.description).toBe('=HYPERLINK("x")');
  });

  it("recusa colunas repetidas, negativas ou não inteiras", () => {
    expect(readCsv("a;b", { dateColumn: 0, amountColumn: 0, hasHeader: false })).toEqual({
      ok: false,
      error: "bad_columns",
    });
    expect(readCsv("a;b", { dateColumn: -1, amountColumn: 1, hasHeader: false })).toEqual({
      ok: false,
      error: "bad_columns",
    });
    expect(readCsv("a;b", { dateColumn: 0, amountColumn: 1.5, hasHeader: false })).toEqual({
      ok: false,
      error: "bad_columns",
    });
    expect(
      readCsv("a;b", { dateColumn: 0, amountColumn: 1, descriptionColumn: 1, hasHeader: false }),
    ).toEqual({
      ok: false,
      error: "bad_columns",
    });
  });

  it("recusa arquivo vazio, só com cabeçalho, binário ou com linhas demais", () => {
    const options = { dateColumn: 0, amountColumn: 1, hasHeader: true };
    expect(readCsv("\n\n", options)).toEqual({ ok: false, error: "empty" });
    expect(readCsv("data;valor\n", options)).toEqual({ ok: false, error: "empty" });
    expect(readCsv(new Uint8Array([0x61, 0x00]), options)).toEqual({
      ok: false,
      error: "not_text",
    });
    expect(readCsv("01/12/2026;1\n".repeat(MAX_STATEMENT_LINES + 2), options)).toEqual({
      ok: false,
      error: "too_many_lines",
    });
  });
});

describe("pedaços do leitor de CSV", () => {
  it("acha o separador pela primeira linha, fora de aspas", () => {
    expect(detectDelimiter("a;b;c\n1,2,3,4,5")).toBe(";");
    expect(detectDelimiter('"a;b",c,d')).toBe(",");
    expect(detectDelimiter("a\tb")).toBe("\t");
    expect(detectDelimiter("sozinho")).toBe(";");
  });

  it("mostra as primeiras linhas cruas para a pessoa escolher as colunas", () => {
    expect(readCsvRows('a;b\n"c;d";e', ";", 1)).toBeNull();
    expect(readCsvRows('a;b\n"c;d";e', ";")).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ["c;d", "e"] },
    ]);
  });

  it.each([
    ["-1.234,56", -123456],
    ["R$ 1.234,56", 123456],
    ["-R$ 10", -1000],
    ["(12,34)", -1234],
    ["12,34-", -1234],
    ["+5", 500],
    ["1.234.567,8", 123456780],
    ["0,5", 50],
    ["1,230", 123],
  ])("valor %s com vírgula nos centavos → %i centavos", (text, cents) => {
    expect(parseCsvAmount(text, ",")).toBe(cents);
  });

  it.each(["", "abc", "1,2,3", "12.34", "1.23,00", "--1", "-(1)", "-1-", "1,234", "9999999999999"])(
    "valor %s com vírgula nos centavos é recusado",
    (text) => {
      expect(parseCsvAmount(text, ",")).toBeNull();
    },
  );

  it.each([
    ["31/12/2026", "dmy", "2026-12-31"],
    ["1.2.26", "dmy", "2026-02-01"],
    ["2026-12-31T00:00:00", "ymd", "2026-12-31"],
    ["12/31/2026", "mdy", "2026-12-31"],
  ] as const)("data %s (%s) → %s", (text, format, date) => {
    expect(parseCsvDate(text, format)).toBe(date);
  });

  it.each([
    ["29/02/2026", "dmy"],
    ["2026-13-01", "ymd"],
    ["31/12/226", "dmy"],
    ["hoje", "dmy"],
  ] as const)("data %s (%s) é recusada", (text, format) => {
    expect(parseCsvDate(text, format)).toBeNull();
  });
});

describe("pedaços comuns", () => {
  it("confere se a data existe", () => {
    expect(civilDate(2028, 2, 29)).toBe("2028-02-29");
    expect(civilDate(2026, 2, 29)).toBeNull();
    expect(civilDate(1899, 1, 1)).toBeNull();
  });

  it("tira o BOM do começo e lê UTF-8 antes de Windows-1252", () => {
    expect(decodeStatement("\uFEFFabc")).toBe("abc");
    expect(decodeStatement(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe("a");
    expect(decodeStatement(new Uint8Array(Buffer.from("ação", "utf8")))).toBe("ação");
    expect(decodeStatement(new Uint8Array([0x61, 0xe7, 0xe3, 0x6f]))).toBe("ação");
  });
});
