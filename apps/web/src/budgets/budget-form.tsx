"use client";

import { useState, type FormEvent } from "react";
import type { CategoryOption } from "../entries/client";
import { centsToInput, parseCents } from "../entries/money";
import type { BudgetClient, BudgetView } from "./client";
import { budgetCopy as text } from "./copy";
import styles from "./budget.module.css";

// Formulário dos limites do mês (RF-ORC-03): um campo por categoria de gasto e o valor que a pessoa
// quer guardar. Salvar troca a lista inteira, como o PUT da API. Aceitar a sugestão (RF-ORC-05) só
// preenche os campos; a pessoa confere e salva.

export type Draft = { reserve: string; limits: Record<string, string> };

export function draftFrom(budget: BudgetView): Draft {
  return {
    reserve: budget.free.reserve > 0 ? centsToInput(budget.free.reserve) : "",
    limits: Object.fromEntries(budget.categories.map((c) => [c.categoryId, centsToInput(c.limit)])),
  };
}

export function BudgetForm({
  client,
  month,
  budget,
  categories,
  initial,
  onSaved,
  onCancel,
}: {
  client: BudgetClient;
  month: string;
  budget: BudgetView;
  categories: CategoryOption[];
  initial: Draft;
  onSaved: (budget: BudgetView) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Categorias de gasto visíveis, e as escondidas que já têm limite (para não sumir com ele).
  const shown = (c: CategoryOption) => !c.hidden || draft.limits[c.id];
  const fields = categories
    .filter((c) => c.kind === "expense" && shown(c))
    .flatMap((c) => [
      { id: c.id, name: c.name, child: false },
      ...c.children.filter(shown).map((k) => ({ id: k.id, name: k.name, child: true })),
    ]);

  const setLimit = (id: string, value: string) =>
    setDraft((d) => ({ ...d, limits: { ...d.limits, [id]: value } }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let reserve = 0;
    if (draft.reserve.trim()) {
      const value = parseCents(draft.reserve);
      if (value === null) return setError(text.badValue(text.reserve.toLowerCase()));
      reserve = value;
    }
    const limits: { categoryId: string; amount: number }[] = [];
    for (const field of fields) {
      const raw = draft.limits[field.id]?.trim() ?? "";
      if (!raw) continue;
      const amount = parseCents(raw);
      if (amount === null) return setError(text.badValue(field.name));
      limits.push({ categoryId: field.id, amount });
    }
    setBusy(true);
    const result = await client.save(month, {
      ...(budget.version === null ? {} : { version: budget.version }),
      reserve,
      limits,
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(result.value);
  }

  return (
    <form
      className={`auth-form ${styles.form}`}
      method="post"
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      aria-describedby={error ? "budget-error" : "budget-hint"}
    >
      <p id="budget-hint" className="muted">
        {text.formHint}
      </p>
      <label>
        {text.reserveField}
        <input
          name="reserve"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={draft.reserve}
          onChange={(e) => setDraft((d) => ({ ...d, reserve: e.target.value }))}
        />
      </label>
      {fields.map((field) => (
        <label key={field.id} className={field.child ? styles.child : undefined}>
          {text.limitField(field.name)}
          <input
            name={`limit-${field.id}`}
            inputMode="decimal"
            autoComplete="off"
            placeholder={text.placeholder}
            value={draft.limits[field.id] ?? ""}
            onChange={(e) => setLimit(field.id, e.target.value)}
          />
        </label>
      ))}
      {error && (
        <p id="budget-error" className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.save}
        </button>
        <button type="button" className={styles.button} onClick={onCancel}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}
