import { debtCopy } from "../debts/copy";
import { prefix } from "./draft";

// Renda, gastos fixos e dívidas do diagnóstico em andamento (M2-25). São dados sensíveis: ficam numa chave
// só deles, com o dono da conta, por no máximo 24 horas. Somem ao concluir, ao sair da conta
// (`clearDiagnosisDraft` apaga tudo com o prefixo) e quando outra pessoa entra no mesmo navegador.

export interface MonthlyItem {
  amount: number;
  dayOfMonth: number;
  categoryId?: string;
  description?: string;
}

export type DebtKind = keyof typeof debtCopy.kinds;

export interface DebtItem {
  kind: DebtKind;
  description?: string;
  monthlyPayment: number;
  remainingInstallments: number;
  /** `null` quando a pessoa não sabe: nunca vira zero. */
  remainingPrincipal: number | null;
  monthlyRate: number | null;
}

export interface Answers {
  owner: string;
  savedAt: number;
  /** Chave de idempotência do envio: a mesma em toda nova tentativa deste diagnóstico. */
  key: string;
  incomes: MonthlyItem[];
  fixedExpenses: MonthlyItem[];
  debts: DebtItem[];
  accountId: string | null;
}

/** Os mesmos limites da API (`diagnosis.schemas.ts`). */
export const limits = { incomes: 10, fixedExpenses: 40, debts: 20 } as const;

const answersKey = `${prefix}answers.v1`;
/** Menor ou igual à validade da chave de idempotência na API (24 h): um reenvio nunca duplica. */
const maxAge = 24 * 60 * 60 * 1000;

export const emptyAnswers = (owner: string, now = Date.now()): Answers => ({
  owner,
  savedAt: now,
  key: crypto.randomUUID(),
  incomes: [],
  fixedExpenses: [],
  debts: [],
  accountId: null,
});

const isInt = (value: unknown, min: number, max: number): value is number =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const maxCents = 999_999_999_999;
const isText = (value: unknown) => value === undefined || typeof value === "string";

function isMonthly(value: unknown): value is MonthlyItem {
  const item = value as Partial<MonthlyItem> | null;
  return (
    typeof item === "object" &&
    item !== null &&
    isInt(item.amount, 1, maxCents) &&
    isInt(item.dayOfMonth, 1, 31) &&
    isText(item.categoryId) &&
    isText(item.description)
  );
}

function isDebt(value: unknown): value is DebtItem {
  const item = value as Partial<DebtItem> | null;
  return (
    typeof item === "object" &&
    item !== null &&
    typeof item.kind === "string" &&
    Object.hasOwn(debtCopy.kinds, item.kind) &&
    isText(item.description) &&
    isInt(item.monthlyPayment, 1, maxCents) &&
    isInt(item.remainingInstallments, 1, 600) &&
    (item.remainingPrincipal === null || isInt(item.remainingPrincipal, 0, maxCents)) &&
    (item.monthlyRate === null || isInt(item.monthlyRate, 0, 100_000))
  );
}

/** Lê as respostas guardadas. Estragadas, vencidas ou de outra pessoa não valem. */
export function parseAnswers(raw: string | null, owner: string, now = Date.now()): Answers | null {
  if (raw === null) return null;
  let stored: Partial<Answers> | null;
  try {
    stored = JSON.parse(raw) as Partial<Answers> | null;
  } catch {
    return null;
  }
  if (!stored || typeof stored !== "object" || stored.owner !== owner) return null;
  const { savedAt, key, incomes, fixedExpenses, debts, accountId } = stored;
  if (typeof savedAt !== "number" || savedAt > now || now - savedAt >= maxAge) return null;
  if (typeof key !== "string" || key.length < 8) return null;
  if (!Array.isArray(incomes) || !incomes.every(isMonthly)) return null;
  if (!Array.isArray(fixedExpenses) || !fixedExpenses.every(isMonthly)) return null;
  if (!Array.isArray(debts) || !debts.every(isDebt)) return null;
  return {
    owner,
    savedAt,
    key,
    incomes,
    fixedExpenses,
    debts,
    accountId: typeof accountId === "string" ? accountId : null,
  };
}

/** Respostas desta pessoa; o que não vale mais é apagado na hora. */
export function loadAnswers(owner: string): Answers | null {
  try {
    const answers = parseAnswers(window.localStorage.getItem(answersKey), owner);
    if (!answers) window.localStorage.removeItem(answersKey);
    return answers;
  } catch {
    return null;
  }
}

/** `false` quando o navegador não deixa guardar. */
export function storeAnswers(answers: Answers | null): boolean {
  try {
    if (answers) window.localStorage.setItem(answersKey, JSON.stringify(answers));
    else window.localStorage.removeItem(answersKey);
    return true;
  } catch {
    return false;
  }
}

/** "1,99" ou "1.99" em pontos-base (199); `null` se não for uma taxa de 0 a 1000%. */
export function parseRate(input: string): number | null {
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?\s*%?$/.exec(input.trim());
  if (!match) return null;
  const points = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return points <= 100_000 ? points : null;
}
