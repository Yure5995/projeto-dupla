// Leitor de CSV genérico (M3-15, RF-LAN-03): a pessoa diz qual coluna é a data, o valor e a descrição.
// Segue o RFC 4180 (aspas, aspas dobradas e quebra de linha dentro de aspas). O separador é `;`, `,`
// ou tabulação; sem escolha, vale o que mais aparece na primeira linha.
// A M3-16 usa `readCsvRows` para mostrar as primeiras linhas cruas e a pessoa escolher as colunas.

import {
  civilDate,
  cleanDescription,
  decodeStatement,
  MAX_STATEMENT_LINES,
  type SkippedLine,
  type StatementLine,
  type StatementResult,
  toCents,
} from "./statement";

export type CsvDelimiter = ";" | "," | "\t";
/** Como a data vem escrita: dia/mês/ano (o comum no Brasil), ano-mês-dia ou mês/dia/ano. */
export type CsvDateFormat = "dmy" | "ymd" | "mdy";

export interface CsvOptions {
  /** Colunas contadas a partir de 0, na ordem do arquivo. */
  dateColumn: number;
  amountColumn: number;
  descriptionColumn?: number;
  /** A primeira linha tem os nomes das colunas e não entra. */
  hasHeader: boolean;
  delimiter?: CsvDelimiter;
  /** Padrão: `dmy`. */
  dateFormat?: CsvDateFormat;
  /** O que separa os centavos. Padrão: vírgula. O outro sinal, se vier, é de milhar. */
  decimalSeparator?: "," | ".";
}

const DELIMITERS: CsvDelimiter[] = [";", ",", "\t"];

/** O separador que mais aparece fora de aspas na primeira linha. Empate ou nenhum: `;`. */
export function detectDelimiter(text: string): CsvDelimiter {
  const counts = new Map<CsvDelimiter, number>(DELIMITERS.map((d) => [d, 0]));
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) break;
    else if (!quoted && counts.has(char as CsvDelimiter)) {
      counts.set(char as CsvDelimiter, (counts.get(char as CsvDelimiter) ?? 0) + 1);
    }
  }
  let best: CsvDelimiter = ";";
  for (const d of DELIMITERS) if ((counts.get(d) ?? 0) > (counts.get(best) ?? 0)) best = d;
  return best;
}

/**
 * Texto → linhas de células. Linhas vazias somem. Cada linha leva o número em que começa no arquivo.
 * Mais de `limit` linhas: `null`.
 */
export function readCsvRows(
  text: string,
  delimiter: CsvDelimiter,
  limit: number = MAX_STATEMENT_LINES + 1,
): { line: number; cells: string[] }[] | null {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  let i = 0;
  const endRow = (): boolean => {
    cells.push(cell);
    if (cells.some((value) => value.trim() !== "")) {
      if (rows.length === limit) return false;
      rows.push({ line: rowLine, cells });
    }
    cells = [];
    cell = "";
    return true;
  };
  while (i < text.length) {
    const char = text[i] as string;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 2;
        continue;
      }
      if (char === '"') quoted = false;
      else {
        if (char === "\n") line += 1;
        cell += char;
      }
      i += 1;
      continue;
    }
    if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === delimiter) {
      cells.push(cell);
      cell = "";
    } else if (char === "\r" || char === "\n") {
      if (!endRow()) return null;
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      line += 1;
      rowLine = line;
    } else cell += char;
    i += 1;
  }
  if (cell !== "" || cells.length > 0) {
    if (!endRow()) return null;
  }
  return rows;
}

export function readCsv(input: Uint8Array | string, options: CsvOptions): StatementResult {
  const columns = [options.dateColumn, options.amountColumn, options.descriptionColumn].filter(
    (column): column is number => column !== undefined,
  );
  if (columns.some((column) => !Number.isInteger(column) || column < 0 || column > 255)) {
    return { ok: false, error: "bad_columns" };
  }
  if (new Set(columns).size !== columns.length) return { ok: false, error: "bad_columns" };

  const text = decodeStatement(input);
  if (text === null) return { ok: false, error: "not_text" };
  const rows = readCsvRows(text, options.delimiter ?? detectDelimiter(text));
  if (rows === null) return { ok: false, error: "too_many_lines" };
  const data = options.hasHeader ? rows.slice(1) : rows;
  if (data.length === 0) return { ok: false, error: "empty" };

  const dateFormat = options.dateFormat ?? "dmy";
  const decimal = options.decimalSeparator ?? ",";
  const lines: StatementLine[] = [];
  const skipped: SkippedLine[] = [];
  for (const { line: position, cells } of data) {
    const rawDate = cells[options.dateColumn];
    const rawAmount = cells[options.amountColumn];
    if (rawDate === undefined || rawAmount === undefined) {
      skipped.push({ position, reason: "missing_column" });
      continue;
    }
    const date = parseCsvDate(rawDate, dateFormat);
    if (date === null) {
      skipped.push({ position, reason: "invalid_date" });
      continue;
    }
    const amount = parseCsvAmount(rawAmount, decimal);
    if (amount === null) {
      skipped.push({ position, reason: "invalid_amount" });
      continue;
    }
    if (amount === 0) {
      skipped.push({ position, reason: "zero_amount" });
      continue;
    }
    const description =
      options.descriptionColumn === undefined
        ? null
        : cleanDescription(cells[options.descriptionColumn]);
    lines.push({ date, amount, description, bankId: null });
  }
  return { ok: true, lines, skipped };
}

/** Aceita `/`, `-` ou `.` entre as partes, ano com 2 ou 4 dígitos e hora depois (que é ignorada). */
export function parseCsvDate(value: string, format: CsvDateFormat): string | null {
  const match = /^\s*(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ T].*)?$/.exec(value);
  if (!match) return null;
  const [a, b, c] = [match[1] ?? "", match[2] ?? "", match[3] ?? ""];
  const [yearText, month, day] =
    format === "ymd"
      ? [a, Number(b), Number(c)]
      : format === "mdy"
        ? [c, Number(a), Number(b)]
        : [c, Number(b), Number(a)];
  if (yearText.length !== 2 && yearText.length !== 4) return null;
  const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText);
  return civilDate(year, month, day);
}

/**
 * Valor escrito como numa planilha brasileira: `-1.234,56`, `R$ 1.234,56`, `(12,34)` e `12,34-`
 * são negativos quando têm o sinal ou os parênteses. O separador de milhar só vale em grupos de 3.
 */
export function parseCsvAmount(value: string, decimal: "," | "."): number | null {
  let text = value.replace(/[\s\u00a0]/g, "").replace(/^R\$/i, "");
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  const sign = /^([+-]?)(?:R\$)?(.*?)(-?)$/i.exec(text);
  if (!sign) return null;
  if (sign[1] === "-" || sign[3] === "-") {
    if (negative || (sign[1] === "-" && sign[3] === "-")) return null;
    negative = true;
  }
  const body = sign[2] ?? "";
  const thousands = decimal === "," ? "." : ",";
  const [whole = "", fraction = "", extra] = body.split(decimal);
  if (extra !== undefined || whole === "") return null;
  const groups = whole.split(thousands);
  if (groups.length > 1 && !/^\d{1,3}$/.test(groups[0] ?? "")) return null;
  if (groups.slice(1).some((group) => !/^\d{3}$/.test(group))) return null;
  return toCents(negative, groups.join(""), fraction);
}
