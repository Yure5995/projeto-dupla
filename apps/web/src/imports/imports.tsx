"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Card } from "../components";
import { entriesClient, type AccountOption, type CategoryOption } from "../entries/client";
import { recurrencesClient } from "../recurrences/client";
import { importsClient, type ConfirmInput, type ConfirmView, type ImportView } from "./client";
import { importsCopy as text } from "./copy";
import type { CsvColumns } from "./csv-preview";
import styles from "./imports.module.css";
import { Preview } from "./preview";
import { UploadForm } from "./upload-form";

// Tela de importação de extrato (M3-18, RF-LAN-03, 04, 05 e 11), em três passos: escolher o arquivo,
// conferir a prévia e ver o que entrou. Se o que entrou tem gastos que se repetem todo mês ou todo ano,
// avisa e leva para a pergunta "é uma assinatura?" em Contas recorrentes (M3-28, RF-ASS-02).

type Step =
  | { name: "choose" }
  | { name: "preview"; view: ImportView }
  | { name: "done"; result: ConfirmView; suggestions: number };

export function Imports() {
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);
  const client = useMemo(() => importsClient(today), [today]);
  const [accounts, setAccounts] = useState<AccountOption[] | null>(null);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [step, setStep] = useState<Step>({ name: "choose" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const entries = entriesClient(today);
    void Promise.all([entries.accounts(), entries.categories()]).then(([acc, cat]) => {
      if (acc.ok) setAccounts(acc.value);
      else setError(acc.message);
      if (cat.ok) setCategories(cat.value);
      else setError(cat.message);
    });
  }, [today]);

  /** Troca o passo e leva o foco para o começo dele: o botão que a pessoa apertou sumiu da tela. */
  function go(next: Step) {
    setError("");
    setStep(next);
    content.current?.focus();
  }

  async function send(accountId: string, file: File, columns: CsvColumns | null) {
    setError("");
    setBusy(true);
    const result = await client.upload(accountId, file, columns);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    go({ name: "preview", view: result.value });
  }

  async function confirm(id: string, input: ConfirmInput) {
    setError("");
    setBusy(true);
    const result = await client.confirm(id, input);
    if (!result.ok) {
      setBusy(false);
      return setError(result.message);
    }
    // O extrato já entrou: se a pergunta das assinaturas falhar, só não aparece o aviso.
    const suggestions =
      result.value.created > 0 ? await recurrencesClient(today).suggestions() : null;
    setBusy(false);
    go({
      name: "done",
      result: result.value,
      suggestions: suggestions?.ok ? suggestions.value.length : 0,
    });
  }

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <div ref={content} tabIndex={-1} className={styles.content}>
        {step.name === "choose" && (
          <Card title={text.choose} variant="full">
            {accounts === null ? (
              !error && <p className="muted">{text.loading}</p>
            ) : accounts.length === 0 ? (
              <p>{text.noAccounts}</p>
            ) : (
              <UploadForm
                accounts={accounts}
                busy={busy}
                onSend={(accountId, file, columns) => void send(accountId, file, columns)}
              />
            )}
          </Card>
        )}
        {step.name === "preview" && (
          <Card title={text.preview} variant="full">
            <Preview
              client={client}
              initial={step.view}
              categories={categories}
              busy={busy}
              onConfirm={(input) => void confirm(step.view.id, input)}
              onCancel={() => go({ name: "choose" })}
            />
          </Card>
        )}
        {step.name === "done" && (
          <Card title={text.done} variant="full">
            <p>{text.created(step.result.created)}</p>
            {step.result.duplicates > 0 && <p>{text.duplicatesDone(step.result.duplicates)}</p>}
            {step.result.excluded > 0 && <p>{text.excludedDone(step.result.excluded)}</p>}
            {step.suggestions > 0 && (
              <p>
                {text.suggestionsFound(step.suggestions)}{" "}
                <Link href="/recorrentes">{text.suggestionsLink}</Link>
              </p>
            )}
            <div className={styles.actions}>
              <Link className={styles.primary} href="/lancamentos">
                {text.seeEntries}
              </Link>
              <button
                type="button"
                className={styles.button}
                onClick={() => go({ name: "choose" })}
              >
                {text.another}
              </button>
            </div>
          </Card>
        )}
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </>
  );
}
