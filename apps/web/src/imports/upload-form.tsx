"use client";

import { useRef, useState, type FormEvent } from "react";
import type { AccountOption } from "../entries/client";
import { importsCopy as text } from "./copy";
import {
  decode,
  guessDateFormat,
  guessDecimal,
  isOfx,
  sampleCsv,
  type CsvColumns,
  type CsvSample,
  type DateFormat,
  type DecimalSeparator,
} from "./csv-preview";
import styles from "./imports.module.css";

// Primeiro passo da importação (RF-LAN-03): a conta, o arquivo e, se for CSV, o que é cada coluna.

/** O mesmo limite da API (RNF-SEG-23). */
const MAX_BYTES = 10 * 1024 * 1024;
const SHOWN_ROWS = 4;

interface Choice {
  date: number | null;
  amount: number | null;
  description: number | null;
  hasHeader: boolean;
  dateFormat: DateFormat;
  decimal: DecimalSeparator;
}

function firstChoice({ rows, guess }: CsvSample): Choice {
  return {
    date: guess.dateColumn,
    amount: guess.amountColumn,
    description: guess.descriptionColumn,
    hasHeader: guess.hasHeader,
    dateFormat: guess.dateColumn === null ? "dmy" : guessDateFormat(rows, guess.dateColumn),
    decimal: guess.amountColumn === null ? "," : guessDecimal(rows, guess.amountColumn),
  };
}

function ColumnSelect({
  label,
  empty,
  sample,
  value,
  onChange,
}: {
  label: string;
  empty: string;
  sample: CsvSample;
  value: number | null;
  onChange: (column: number | null) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
      >
        <option value="">{empty}</option>
        {Array.from({ length: sample.width }, (_, column) => (
          <option key={column} value={column}>
            {text.columnOption(
              sample.header?.[column] || text.columnNumber(column + 1),
              (sample.example[column] ?? "").slice(0, 30),
            )}
          </option>
        ))}
      </select>
    </label>
  );
}

export function UploadForm({
  accounts,
  busy,
  onSend,
}: {
  accounts: AccountOption[];
  busy: boolean;
  onSend: (accountId: string, file: File, columns: CsvColumns | null) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [sample, setSample] = useState<CsvSample | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [error, setError] = useState("");
  // Trocar de arquivo enquanto o anterior ainda é lido: vale só o último.
  const latest = useRef<File | null>(null);

  async function pick(next: File | null) {
    latest.current = next;
    setFile(null);
    setSample(null);
    setChoice(null);
    setError("");
    if (!next) return;
    if (next.size > MAX_BYTES) return setError(text.tooBig);
    let content: string | null;
    try {
      content = decode(new Uint8Array(await next.arrayBuffer()));
    } catch {
      if (latest.current === next) setError(text.unreadable);
      return;
    }
    if (latest.current !== next) return;
    setFile(next);
    // Arquivo que não é texto segue para a API, que recusa e explica.
    if (content === null || isOfx(content)) return;
    const csv = sampleCsv(content);
    setSample(csv);
    setChoice(firstChoice(csv));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accountId = String(new FormData(event.currentTarget).get("accountId") ?? "");
    if (!file) return setError(error || text.missingFile);
    if (!sample || !choice) return onSend(accountId, file, null);
    const { date, amount, description } = choice;
    if (date === null || amount === null) return setError(text.missingColumns);
    if (date === amount || description === date || description === amount)
      return setError(text.sameColumns);
    onSend(accountId, file, {
      dateColumn: date,
      amountColumn: amount,
      descriptionColumn: description,
      hasHeader: choice.hasHeader,
      delimiter: sample.guess.delimiter,
      dateFormat: choice.dateFormat,
      decimalSeparator: choice.decimal,
    });
  }

  function change(changes: Partial<Choice>) {
    setError("");
    setChoice((current) => current && { ...current, ...changes });
  }

  return (
    <form
      className={`auth-form ${styles.form}`}
      method="post"
      onSubmit={submit}
      aria-describedby={error ? "import-error" : undefined}
    >
      <p>{text.intro}</p>
      <label>
        {text.account}
        <select name="accountId" required>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {text.file}
        <input
          type="file"
          accept=".ofx,.csv,.txt,text/csv,application/x-ofx"
          onChange={(e) => void pick(e.target.files?.[0] ?? null)}
        />
      </label>
      {sample && choice && (
        <fieldset className={styles.columns}>
          <legend>{text.columns}</legend>
          <p>{text.columnsIntro}</p>
          <div className={styles.scroll} role="region" aria-label={text.sample} tabIndex={0}>
            <table>
              <caption>{text.sample}</caption>
              <thead>
                <tr>
                  {Array.from({ length: sample.width }, (_, column) => (
                    <th key={column} scope="col">
                      {text.columnNumber(column + 1)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sample.rows.slice(0, SHOWN_ROWS).map((row, index) => (
                  <tr key={index}>
                    {Array.from({ length: sample.width }, (_, column) => (
                      <td key={column}>{row[column] ?? ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ColumnSelect
            label={text.dateColumn}
            empty={text.chooseColumn}
            sample={sample}
            value={choice.date}
            onChange={(date) =>
              change({
                date,
                ...(date === null ? {} : { dateFormat: guessDateFormat(sample.rows, date) }),
              })
            }
          />
          <ColumnSelect
            label={text.amountColumn}
            empty={text.chooseColumn}
            sample={sample}
            value={choice.amount}
            onChange={(amount) =>
              change({
                amount,
                ...(amount === null ? {} : { decimal: guessDecimal(sample.rows, amount) }),
              })
            }
          />
          <ColumnSelect
            label={text.descriptionColumn}
            empty={text.noDescription}
            sample={sample}
            value={choice.description}
            onChange={(description) => change({ description })}
          />
          <label>
            {text.dateFormat}
            <select
              value={choice.dateFormat}
              onChange={(e) => change({ dateFormat: e.target.value as DateFormat })}
            >
              {(["dmy", "ymd", "mdy"] as const).map((format) => (
                <option key={format} value={format}>
                  {text.dateFormats[format]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text.decimal}
            <select
              value={choice.decimal}
              onChange={(e) => change({ decimal: e.target.value as DecimalSeparator })}
            >
              {([",", "."] as const).map((separator) => (
                <option key={separator} value={separator}>
                  {text.decimals[separator]}
                </option>
              ))}
            </select>
          </label>
          <label className="auth-check">
            <input
              type="checkbox"
              checked={choice.hasHeader}
              onChange={(e) => change({ hasHeader: e.target.checked })}
            />
            {text.hasHeader}
          </label>
        </fieldset>
      )}
      {error && (
        <p id="import-error" className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.sending : text.send}
        </button>
      </div>
    </form>
  );
}
