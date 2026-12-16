// Leitor de OFX (M3-15, RF-LAN-03, RNF-SEG-24).
//
// Protegido contra XML malicioso sem biblioteca de XML: o leitor não interpreta DTD nem entidades.
// Arquivo com `<!DOCTYPE` ou `<!ENTITY` é recusado (fecha a porta para XXE e "billion laughs");
// das entidades, só as cinco do XML e as numéricas viram caractere. Serve para OFX 1.x (SGML,
// com tags sem fechar) e 2.x (XML), de conta e de cartão: os dois trazem as transações em `<STMTTRN>`.
// Tudo é lido com `indexOf` e expressões sem repetição aninhada, então o tempo cresce em linha reta
// com o tamanho do arquivo.

import {
  civilDate,
  cleanBankId,
  cleanDescription,
  decodeStatement,
  MAX_STATEMENT_LINES,
  type SkippedLine,
  type StatementLine,
  type StatementResult,
  toCents,
} from "./statement";

const UNSAFE = /<!\s*(DOCTYPE|ENTITY)/i;

export function readOfx(input: Uint8Array | string): StatementResult {
  const text = decodeStatement(input);
  if (text === null) return { ok: false, error: "not_text" };
  if (UNSAFE.test(text)) return { ok: false, error: "unsafe_xml" };
  if (!/<OFX>/i.test(text)) return { ok: false, error: "not_ofx" };

  const blocks = transactionBlocks(text);
  if (blocks === null) return { ok: false, error: "too_many_lines" };
  if (blocks.length === 0) return { ok: false, error: "empty" };

  const lines: StatementLine[] = [];
  const skipped: SkippedLine[] = [];
  blocks.forEach((block, index) => {
    const position = index + 1;
    const date = parseOfxDate(field(block, "DTPOSTED"));
    if (date === null) {
      skipped.push({ position, reason: "invalid_date" });
      return;
    }
    const amount = parseOfxAmount(field(block, "TRNAMT"));
    if (amount === null) {
      skipped.push({ position, reason: "invalid_amount" });
      return;
    }
    if (amount === 0) {
      skipped.push({ position, reason: "zero_amount" });
      return;
    }
    // Os bancos brasileiros costumam pôr a descrição no MEMO; o NAME fica de reserva.
    const description =
      cleanDescription(field(block, "MEMO")) ?? cleanDescription(field(block, "NAME"));
    lines.push({ date, amount, description, bankId: cleanBankId(field(block, "FITID")) });
  });
  return { ok: true, lines, skipped };
}

/**
 * O miolo de cada `<STMTTRN>`. Sem o fechamento (OFX malformado), a transação vai até a próxima
 * ou até o fim. Mais de `MAX_STATEMENT_LINES` transações: `null`.
 */
function transactionBlocks(text: string): string[] | null {
  const opens: { tag: number; body: number }[] = [];
  for (const match of text.matchAll(/<STMTTRN>/gi)) {
    if (opens.length === MAX_STATEMENT_LINES) return null;
    opens.push({ tag: match.index, body: match.index + match[0].length });
  }
  const closes = Array.from(text.matchAll(/<\/STMTTRN>/gi), (match) => match.index);
  let c = 0;
  return opens.map(({ body }, index) => {
    while (c < closes.length && (closes[c] ?? 0) < body) c += 1;
    const end = Math.min(closes[c] ?? text.length, opens[index + 1]?.tag ?? text.length);
    return text.slice(body, end);
  });
}

/** Valor do elemento `<TAG>`: vai até o próximo `<` ou o fim da linha (serve para SGML e XML). */
function field(block: string, tag: string): string | undefined {
  const match = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(block);
  return match?.[1] === undefined ? undefined : decodeEntities(match[1]);
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,4});/gi, (whole, name: string) => {
    if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
    const code =
      name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** `AAAAMMDD`, com ou sem hora e fuso depois (`20261215120000[-3:BRT]`): fica a data do banco. */
function parseOfxDate(value: string | undefined): string | null {
  const match = /^\s*(\d{4})(\d{2})(\d{2})/.exec(value ?? "");
  if (!match) return null;
  return civilDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** O OFX usa ponto nos centavos; alguns bancos daqui mandam vírgula. Os dois passam. */
function parseOfxAmount(value: string | undefined): number | null {
  const match = /^([+-]?)(\d+)(?:[.,](\d*))?$/.exec((value ?? "").replace(/\s/g, ""));
  if (!match) return null;
  return toCents(match[1] === "-", match[2] ?? "", match[3] ?? "");
}
