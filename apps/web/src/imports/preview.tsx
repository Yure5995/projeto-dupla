"use client";

import { useState } from "react";
import { Money } from "../components";
import type { CategoryOption } from "../entries/client";
import { brDate } from "../entries/money";
import type { ConfirmInput, ImportLine, ImportsClient, ImportView } from "./client";
import { importsCopy as text } from "./copy";
import styles from "./imports.module.css";

// Segundo passo da importação: a pessoa confere as linhas novas, corrige a categoria (RF-LAN-04), tira o que
// não quer e, se corrigiu, pode transformar a correção em regra (RF-LAN-11).

/** Um extrato pode ter milhares de linhas: aparecem aos poucos para a tela não travar. */
const PAGE = 50;

const nameOf = (line: ImportLine) => line.description ?? text.noDescriptionLine;

function CategoryOptions({ categories }: { categories: CategoryOption[] }) {
  return (
    <>
      <option value="">{text.noCategory}</option>
      {categories.map((category) => (
        <optgroup key={category.id} label={category.name}>
          <option value={category.id}>{category.name}</option>
          {category.children
            .filter((child) => !child.hidden)
            .map((child) => (
              <option key={child.id} value={child.id}>
                {child.name}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
}

function RuleForm({
  description,
  onSave,
}: {
  description: string;
  /** Devolve a mensagem de erro, ou `null` se deu certo. */
  onSave: (pattern: string) => Promise<string | null>;
}) {
  const [pattern, setPattern] = useState(description.slice(0, 120));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (pattern.replace(/[^\p{L}\d]/gu, "").length < 2) return setError(text.ruleShort);
    setBusy(true);
    const message = await onSave(pattern);
    setBusy(false);
    setError(message ?? "");
  }

  return (
    <div className={styles.rule}>
      <label>
        {text.rule}
        <input
          value={pattern}
          maxLength={120}
          onChange={(e) => {
            setError("");
            setPattern(e.target.value);
          }}
        />
      </label>
      <button type="button" className={styles.button} disabled={busy} onClick={() => void save()}>
        {text.ruleSave}
      </button>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Preview({
  client,
  initial,
  categories,
  busy,
  onConfirm,
  onCancel,
}: {
  client: ImportsClient;
  initial: ImportView;
  categories: CategoryOption[];
  busy: boolean;
  onConfirm: (input: ConfirmInput) => void;
  onCancel: () => void;
}) {
  const [view, setView] = useState(initial);
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(new Set());
  /** Só as linhas em que a pessoa mexeu. `null` é "sem categoria". */
  const [corrections, setCorrections] = useState<ReadonlyMap<number, string | null>>(new Map());
  /** O aviso de regra criada, por linha: aparece no lugar do formulário dela. */
  const [ruled, setRuled] = useState<ReadonlyMap<number, string>>(new Map());
  const [shown, setShown] = useState(PAGE);

  const visible = categories.filter((category) => !category.hidden);
  const fresh = view.lines.filter((line) => !line.duplicate);
  const duplicates = view.lines.filter((line) => line.duplicate);
  const entering = fresh.filter((line) => !excluded.has(line.number));
  const total = (wanted: (amount: number) => boolean) =>
    entering.reduce((sum, line) => (wanted(line.amount) ? sum + line.amount : sum), 0);

  function toggle(number: number) {
    setExcluded((current) => {
      const next = new Set(current);
      if (!next.delete(number)) next.add(number);
      return next;
    });
  }

  function correct(line: ImportLine, categoryId: string | null) {
    setCorrections((current) => {
      const next = new Map(current);
      // Voltou para a sugestão: deixa de ser correção.
      if (categoryId === (line.suggestion?.categoryId ?? null)) next.delete(line.number);
      else next.set(line.number, categoryId);
      return next;
    });
    setRuled((current) => {
      const next = new Map(current);
      next.delete(line.number);
      return next;
    });
  }

  async function saveRule(line: ImportLine, categoryId: string, pattern: string) {
    const result = await client.createRule(pattern, categoryId);
    if (!result.ok) return result.message;
    // A confirmação já usa a regra nova: a prévia tem que mostrar as mesmas categorias.
    const refreshed = await client.get(view.id);
    if (refreshed.ok) setView(refreshed.value);
    const saved = refreshed.ok ? text.ruleSaved : text.ruleSavedNoRefresh;
    setRuled((current) => new Map(current).set(line.number, saved));
    return null;
  }

  function confirm() {
    onConfirm({
      version: view.version,
      exclude: fresh.filter((line) => excluded.has(line.number)).map((line) => line.number),
      categories: entering
        .filter((line) => corrections.has(line.number))
        .map((line) => ({
          number: line.number,
          categoryId: corrections.get(line.number) ?? null,
        })),
    });
  }

  return (
    <>
      <p>{fresh.length === 0 ? text.allDuplicated : text.previewIntro}</p>
      <ul className={styles.list}>
        {fresh.slice(0, shown).map((line) => {
          const name = nameOf(line);
          const suggested = line.suggestion?.categoryId ?? null;
          const corrected = corrections.has(line.number);
          const categoryId = corrected ? (corrections.get(line.number) ?? null) : suggested;
          const included = !excluded.has(line.number);
          const kind = line.amount > 0 ? "income" : "expense";
          return (
            <li key={line.number} className={included ? "" : styles.out}>
              <label className={styles.line}>
                <input
                  type="checkbox"
                  checked={included}
                  disabled={busy}
                  aria-label={text.include(name)}
                  onChange={() => toggle(line.number)}
                />
                <span className={styles.info}>
                  <strong>{name}</strong>
                  <small>{brDate(line.date)}</small>
                </span>
                <Money cents={line.amount} className={kind === "income" ? "positive" : ""} />
              </label>
              {included && (
                <div className={styles.category}>
                  <select
                    aria-label={text.category(name)}
                    value={categoryId ?? ""}
                    disabled={busy}
                    onChange={(e) => correct(line, e.target.value || null)}
                  >
                    <CategoryOptions categories={visible.filter((c) => c.kind === kind)} />
                  </select>
                  {line.suggestion && !corrected && (
                    <small>
                      {line.suggestion.source === "rule" ? text.fromRule : text.fromHistory}
                    </small>
                  )}
                  {corrected && categoryId && line.description && (
                    <>
                      {!ruled.has(line.number) && (
                        <RuleForm
                          description={line.description}
                          onSave={(pattern) => saveRule(line, categoryId, pattern)}
                        />
                      )}
                      <p className={styles.status} role="status">
                        {ruled.get(line.number)}
                      </p>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {fresh.length > shown && (
        <button type="button" className={styles.button} onClick={() => setShown(shown + PAGE)}>
          {text.more(fresh.length - shown)}
        </button>
      )}
      {duplicates.length > 0 && (
        <details className={styles.details}>
          <summary>{text.duplicates(duplicates.length)}</summary>
          <p>{text.duplicatesHint}</p>
          <ul>
            {duplicates.slice(0, PAGE).map((line) => (
              <li key={line.number}>
                {brDate(line.date)} · {nameOf(line)} · <Money cents={line.amount} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {view.skipped.length > 0 && (
        <details className={styles.details}>
          <summary>{text.skipped(view.skipped.length)}</summary>
          <ul>
            {view.skipped.slice(0, PAGE).map((line) => (
              <li key={line.position}>{text.skippedLine(line.position, line.message)}</li>
            ))}
          </ul>
        </details>
      )}
      {fresh.length > 0 && (
        <dl className={styles.totals}>
          <div>
            <dt>{text.income}</dt>
            <dd>
              <Money cents={total((amount) => amount > 0)} className="positive" />
            </dd>
          </div>
          <div>
            <dt>{text.expense}</dt>
            <dd>
              <Money cents={total((amount) => amount < 0)} />
            </dd>
          </div>
        </dl>
      )}
      {fresh.length > 0 && entering.length === 0 && <p>{text.nothingSelected}</p>}
      <div className={styles.actions}>
        {entering.length > 0 && (
          <button type="button" className={styles.primary} disabled={busy} onClick={confirm}>
            {busy ? text.confirming : text.confirm(entering.length)}
          </button>
        )}
        <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>
          {text.cancel}
        </button>
      </div>
    </>
  );
}
