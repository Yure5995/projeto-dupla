// Olha as primeiras linhas do arquivo no próprio navegador, para a pessoa escolher as colunas do CSV vendo
// exemplos (RF-LAN-03). Quem lê o extrato de verdade é a API (`apps/api/src/imports/csv.ts`): aqui é só
// um palpite inicial, que a pessoa pode mudar.

export type Delimiter = ";" | "," | "\t";
export type DateFormat = "dmy" | "ymd" | "mdy";
export type DecimalSeparator = "," | ".";

/** O que a API precisa saber para ler um CSV. Colunas contadas a partir de 0. */
export interface CsvColumns {
  dateColumn: number;
  amountColumn: number;
  descriptionColumn: number | null;
  hasHeader: boolean;
  delimiter: Delimiter;
  dateFormat: DateFormat;
  decimalSeparator: DecimalSeparator;
}

export interface CsvSample {
  rows: string[][];
  /** Quantas colunas tem a linha mais larga. */
  width: number;
  /** A linha com os nomes das colunas, se houver. */
  header: string[] | null;
  /** A primeira linha que parece um lançamento. */
  example: string[];
  guess: {
    dateColumn: number | null;
    amountColumn: number | null;
    descriptionColumn: number | null;
    hasHeader: boolean;
    delimiter: Delimiter;
  };
}

const SAMPLE_ROWS = 50;
const DELIMITERS: Delimiter[] = [";", ",", "\t"];
const DATE = /^\s*(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})(?:[ T].*)?$/;
const AMOUNT = /^[-+(]?(?:R\$)?[-+]?\d[\d.,]*\)?-?$/i;

const isDate = (cell: string) => DATE.test(cell);
const isAmount = (cell: string) => !isDate(cell) && AMOUNT.test(cell.replace(/\s/g, ""));
const isDataRow = (row: string[]) => row.some(isDate) && row.some(isAmount);

/** Mesma leitura da API: UTF-8 e, se não for, Windows-1252. `null` se o arquivo não é texto. */
export function decode(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export const isOfx = (text: string) => /OFXHEADER|<OFX>/i.test(text);

/** As primeiras linhas não vazias, com aspas no padrão do CSV. */
function firstRows(text: string, delimiter: Delimiter): string[][] {
  const rows: string[][] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some((value) => value !== "")) rows.push(cells);
    cells = [];
    cell = "";
  };
  for (let i = 0; i < text.length && rows.length < SAMPLE_ROWS; i += 1) {
    const char = text.charAt(i);
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (char === delimiter) {
      cells.push(cell.trim());
      cell = "";
    } else if (char === "\n" || char === "\r") endRow();
    else cell += char;
  }
  if (rows.length < SAMPLE_ROWS && (cell !== "" || cells.length > 0)) endRow();
  return rows;
}

const columnWhere = (row: string[], test: (cell: string) => boolean) => {
  const index = row.findIndex(test);
  return index === -1 ? null : index;
};

export function sampleCsv(text: string): CsvSample {
  // O separador certo é o que faz mais linhas parecerem lançamentos; no empate, o que abre mais colunas.
  const { rows, width, delimiter } = DELIMITERS.map((option) => {
    const read = firstRows(text, option);
    const widest = Math.max(0, ...read.map((row) => row.length));
    return { delimiter: option, rows: read, width: widest, data: read.filter(isDataRow).length };
  }).reduce((best, next) =>
    next.data > best.data || (next.data === best.data && next.width > best.width) ? next : best,
  );

  // Alguns bancos põem o nome da conta e o período antes da tabela: os nomes estão logo acima dos dados.
  const firstData = rows.findIndex(isDataRow);
  const header = firstData === 0 ? null : (rows[Math.max(firstData - 1, 0)] ?? null);
  const example = rows[Math.max(firstData, 0)] ?? [];
  const named = (pattern: RegExp) => (header ? columnWhere(header, (c) => pattern.test(c)) : null);

  const dateColumn = columnWhere(example, isDate) ?? named(/^data|^date/i);
  const amountColumn =
    named(/^valor|^amount|^quantia/i) ??
    columnWhere(example, (cell) => isAmount(cell) && /[.,]\d{2}\)?-?$/.test(cell)) ??
    columnWhere(example, isAmount);
  const descriptionColumn =
    named(/descri|hist[oó]rico|lan[cç]amento|estabelecimento|title|memo/i) ??
    columnWhere(example, (cell) => /\p{L}{2}/u.test(cell) && !isAmount(cell) && !isDate(cell));
  return {
    rows,
    width,
    header,
    example,
    guess: {
      dateColumn,
      amountColumn: amountColumn === dateColumn ? null : amountColumn,
      descriptionColumn:
        descriptionColumn === dateColumn || descriptionColumn === amountColumn
          ? null
          : descriptionColumn,
      hasHeader: firstData !== 0,
      delimiter,
    },
  };
}

/** Como a data vem escrita nessa coluna. Na dúvida, dia/mês/ano. */
export function guessDateFormat(rows: string[][], column: number): DateFormat {
  for (const row of rows) {
    const match = DATE.exec(row[column] ?? "");
    if (!match) continue;
    if (match[1]?.length === 4) return "ymd";
    if (Number(match[2]) > 12) return "mdy";
  }
  return "dmy";
}

/** O que separa os centavos nessa coluna. Na dúvida, vírgula. */
export function guessDecimal(rows: string[][], column: number): DecimalSeparator {
  for (const row of rows) {
    const match = /([.,])\d{1,2}\)?-?$/.exec((row[column] ?? "").trim());
    if (match && isAmount(row[column] ?? "")) return match[1] as DecimalSeparator;
  }
  return ",";
}
