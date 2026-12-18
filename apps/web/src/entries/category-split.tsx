"use client";

import { formatBRL } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import type { CategoryLine, CategoryOption } from "./client";
import { entriesCopy as text } from "./copy";
import styles from "./entries.module.css";
import { centsToInput, parseCents } from "./money";

// Divisão de um lançamento em várias categorias (M3-22, RF-LAN-10): cada linha tem categoria e valor, e
// a soma tem que dar o valor do lançamento. A API confere de novo; aqui a pessoa vê na hora quanto falta.

/** Limite de linhas da API. */
const maxLines = 20;

/** Uma linha como está na tela: o valor ainda é o texto digitado. */
export interface SplitLine {
  key: number;
  categoryId: string;
  amount: string;
}

const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

const sumOf = (lines: SplitLine[]) =>
  lines.reduce((sum, line) => sum + (parseCents(line.amount) ?? 0), 0);

const nextKey = (lines: SplitLine[]) => Math.max(0, ...lines.map((line) => line.key)) + 1;

/** Uma linha nova já vem com o que falta para fechar o valor. */
function withNewLine(lines: SplitLine[], total: number | null): SplitLine[] {
  const missing = (total ?? 0) - sumOf(lines);
  const amount = missing > 0 ? centsToInput(missing) : "";
  return [...lines, { key: nextKey(lines), categoryId: "", amount }];
}

/** Começa a divisão pela categoria que já estava escolhida. */
export function startSplit(categoryId: string): SplitLine[] {
  return [
    { key: 1, categoryId, amount: "" },
    { key: 2, categoryId: "", amount: "" },
  ];
}

/** As linhas de um lançamento salvo; `null` quando ele não está dividido. */
export function splitFrom(categories: CategoryLine[]): SplitLine[] | null {
  if (categories.length < 2) return null;
  return categories.map((line, index) => ({
    key: index + 1,
    categoryId: line.categoryId,
    amount: centsToInput(line.amount),
  }));
}

/** As linhas prontas para a API, ou a frase que diz o que falta. */
export function readSplit(lines: SplitLine[], total: number): CategoryLine[] | string {
  const ready: CategoryLine[] = [];
  for (const line of lines) {
    const amount = parseCents(line.amount);
    if (!line.categoryId || amount === null) return text.splitIncomplete;
    if (ready.some((other) => other.categoryId === line.categoryId)) return text.splitRepeated;
    ready.push({ categoryId: line.categoryId, amount });
  }
  return sumOf(lines) === total ? ready : text.splitMismatch;
}

export function CategorySelect({
  kind,
  categories,
  value,
  onChange,
}: {
  kind: "expense" | "income";
  categories: CategoryOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const visible = categories.filter((c) => c.kind === kind && (!c.hidden || c.id === value));
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{text.noCategory}</option>
      {visible.map((category) => (
        <optgroup key={category.id} label={category.name}>
          <option value={category.id}>{category.name}</option>
          {category.children
            .filter((child) => !child.hidden || child.id === value)
            .map((child) => (
              <option key={child.id} value={child.id}>
                {child.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function balanceText(lines: SplitLine[], total: number | null): string {
  if (total === null) return text.splitNeedsAmount;
  const missing = total - sumOf(lines);
  if (missing === 0) return text.splitDone;
  return missing > 0 ? text.splitMissing(brl(missing)) : text.splitOver(brl(-missing));
}

export function CategorySplit({
  kind,
  categories,
  total,
  lines,
  onChange,
  onSingle,
}: {
  kind: "expense" | "income";
  categories: CategoryOption[];
  /** Valor do lançamento em centavos; `null` enquanto não for um valor válido. */
  total: number | null;
  lines: SplitLine[];
  onChange: (lines: SplitLine[]) => void;
  /** Voltar para uma categoria só. */
  onSingle: () => void;
}) {
  const change = (key: number, changes: Partial<SplitLine>) =>
    onChange(lines.map((line) => (line.key === key ? { ...line, ...changes } : line)));

  return (
    <fieldset className={styles.split}>
      <legend>{text.splitTitle}</legend>
      {lines.map((line, index) => (
        <div
          key={line.key}
          className={styles.splitLine}
          role="group"
          aria-label={text.splitPart(index + 1)}
        >
          <label>
            {text.category}
            <CategorySelect
              kind={kind}
              categories={categories}
              value={line.categoryId}
              onChange={(categoryId) => change(line.key, { categoryId })}
            />
          </label>
          <label>
            {text.amount}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={line.amount}
              onChange={(event) => change(line.key, { amount: event.target.value })}
            />
          </label>
          {lines.length > 2 && (
            <button
              type="button"
              className={styles.button}
              aria-label={text.splitRemove(index + 1)}
              onClick={() => onChange(lines.filter((other) => other.key !== line.key))}
            >
              {text.remove}
            </button>
          )}
        </div>
      ))}
      <p className={styles.splitBalance} aria-live="polite">
        {balanceText(lines, total)}
      </p>
      <div className={styles.actions}>
        {lines.length < maxLines && (
          <button
            type="button"
            className={styles.button}
            onClick={() => onChange(withNewLine(lines, total))}
          >
            {text.splitAdd}
          </button>
        )}
        <button type="button" className={styles.button} onClick={onSingle}>
          {text.splitSingle}
        </button>
      </div>
    </fieldset>
  );
}
