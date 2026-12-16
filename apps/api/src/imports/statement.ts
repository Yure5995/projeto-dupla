// O que os leitores de extrato devolvem (M3-15, RF-LAN-03): o OFX e o CSV viram as mesmas linhas.
// A importação (M3-16) mostra a prévia com essas linhas e cria os lançamentos pelo serviço de lançamentos.

/** Uma linha do extrato. */
export interface StatementLine {
  /** Data civil, `AAAA-MM-DD`. */
  date: string;
  /** Centavos com sinal: negativo é saída (gasto), positivo é entrada. Nunca zero. */
  amount: number;
  /** Descrição limpa, até 140 caracteres; `null` se o banco não mandou nenhuma. */
  description: string | null;
  /** Identificador que o banco deu à transação (FITID do OFX). No CSV é `null`: a M3-16 calcula o código. */
  bankId: string | null;
}

/** Por que uma linha ficou de fora. As outras linhas continuam. */
export type SkipReason = "invalid_date" | "invalid_amount" | "zero_amount" | "missing_column";

export interface SkippedLine {
  /** No CSV, o número da linha no arquivo (a 1ª é 1). No OFX, a posição da transação (a 1ª é 1). */
  position: number;
  reason: SkipReason;
}

/** Por que o arquivo inteiro foi recusado. */
export type StatementError =
  "not_text" | "not_ofx" | "unsafe_xml" | "empty" | "too_many_lines" | "bad_columns";

export type StatementResult =
  | { ok: true; lines: StatementLine[]; skipped: SkippedLine[] }
  | { ok: false; error: StatementError };

/** Mais que isso não é extrato de pessoa física: recusa em vez de gastar memória. */
export const MAX_STATEMENT_LINES = 20_000;
/** O mesmo teto do valor de um lançamento (`entries.schemas.ts`). */
export const MAX_AMOUNT_CENTS = 999_999_999_999;
const MAX_DESCRIPTION = 140;
const MAX_BANK_ID = 255;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

/**
 * Bytes do arquivo → texto. Tenta UTF-8; se não for UTF-8 válido, lê como Windows-1252,
 * que é o que muitos bancos brasileiros mandam. Byte zero quer dizer arquivo binário: `null`.
 */
export function decodeStatement(input: Uint8Array | string): string | null {
  if (typeof input === "string") return input.includes("\0") ? null : input.replace(/^\uFEFF/, "");
  if (input.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(input);
  } catch {
    return new TextDecoder("windows-1252").decode(input);
  }
}

/** Tira caracteres de controle, junta espaços e corta em 140. Vazio vira `null`. */
export function cleanDescription(value: string | undefined): string | null {
  if (value === undefined) return null;
  const text = value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  return text === "" ? null : text.slice(0, MAX_DESCRIPTION).trimEnd();
}

export function cleanBankId(value: string | undefined): string | null {
  const text = value?.trim() ?? "";
  return text === "" ? null : text.slice(0, MAX_BANK_ID);
}

/** Confere que ano, mês e dia formam uma data que existe. */
export function civilDate(year: number, month: number, day: number): string | null {
  if (year < 1900 || year > 2999 || month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > last) return null;
  return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Partes do valor → centavos, sem passar por número com vírgula flutuante.
 * Mais de 2 casas só passa se as casas a mais forem zero. Fora do teto, `null`.
 */
export function toCents(negative: boolean, whole: string, fraction: string): number | null {
  if (!/^\d+$/.test(whole) || !/^\d*$/.test(fraction)) return null;
  if (fraction.length > 2 && !/^0+$/.test(fraction.slice(2))) return null;
  const cents = Number(whole) * 100 + Number(fraction.slice(0, 2).padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > MAX_AMOUNT_CENTS) return null;
  return negative ? -cents : cents;
}
