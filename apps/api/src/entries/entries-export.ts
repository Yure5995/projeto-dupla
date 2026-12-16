// Exportar os lançamentos em CSV (M3-20, RF-LAN-12, RNF-SEG-24).
//
// O arquivo abre direto no Excel e no Google Planilhas em português: separador `;`, vírgula nos
// centavos, data dia/mês/ano, UTF-8 com BOM e fim de linha CRLF (RFC 4180).
// Contra fórmula maliciosa: texto que veio da pessoa (descrição, conta, categoria) e começa com
// `=`, `+`, `-`, `@`, tabulação ou CR ganha um `'` na frente, e a planilha mostra como texto.
// O valor é escrito por nós (`-45,90`) e não passa por essa troca.

import { ENTRY_EXPORT_TEXTS as T } from "./entries.texts";
import type { EntryKind } from "./entries.schemas";

export interface ExportRow {
  date: string;
  kind: EntryKind;
  /** Centavos com sinal: o que entrou (+) ou saiu (−) da conta. Na transferência, o valor que mudou de lugar. */
  amount: number;
  account: string;
  toAccount: string | null;
  category: string | null;
  description: string | null;
  paid: boolean;
  dueOn: string | null;
}

const BOM = String.fromCharCode(0xfeff);
const FORMULA_START = /^[=+\-@\t\r]/;

/** Célula de texto que veio da pessoa: neutraliza fórmula e põe aspas quando precisa. */
export function textCell(value: string | null): string {
  if (value === null || value === "") return "";
  return quote(FORMULA_START.test(value) ? `'${value}` : value);
}

function quote(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Centavos → `-1234,56`, sem separador de milhar (a planilha lê como número). */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/** `AAAA-MM-DD` → `DD/MM/AAAA`. */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

/** Entrada fala em receber; o resto (gasto, transferência, saldo inicial, ajuste) em pagar. */
function situation(row: ExportRow): string {
  if (row.kind === "income") return row.paid ? T.received : T.toReceive;
  return row.paid ? T.paid : T.unpaid;
}

export function entriesCsv(rows: ExportRow[]): string {
  const lines = [T.columns.join(";")];
  for (const row of rows) {
    lines.push(
      [
        formatDate(row.date),
        T.kinds[row.kind],
        formatCents(row.amount),
        textCell(row.account),
        textCell(row.toAccount),
        textCell(row.category),
        textCell(row.description),
        situation(row),
        row.dueOn ? formatDate(row.dueOn) : "",
      ].join(";"),
    );
  }
  return `${BOM}${lines.join("\r\n")}\r\n`;
}
