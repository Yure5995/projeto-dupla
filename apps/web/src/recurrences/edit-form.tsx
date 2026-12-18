"use client";

import { useId, useState, type FormEvent } from "react";
import type { AccountOption, CategoryOption, EntryView } from "../entries/client";
import { brDate, parseCents } from "../entries/money";
import { isUntouched, type RecurrencesClient, type RecurrenceView } from "./client";
import { recurrencesCopy as text } from "./copy";
import styles from "./recurrences.module.css";
import { changesFrom, TemplateFields } from "./template-fields";

// Editar (RNF-DAD-08): "só esta" muda o lançamento; "esta e as próximas" muda a recorrência da data dele
// em diante. Lançamento pago ou já mexido só aceita "só esta", porque a API não troca esses. Sem
// lançamento (a próxima data está além dos meses gerados), só dá para mudar dali em diante.

type Scope = "one" | "future";

export function EditForm({
  client,
  recurrence,
  entry,
  from,
  name,
  accounts,
  categories,
  onSaved,
  onCancel,
}: {
  client: RecurrencesClient;
  recurrence: RecurrenceView;
  entry: EntryView | null;
  from: string;
  name: string;
  accounts: AccountOption[];
  categories: CategoryOption[];
  /** Com "esta e as próximas" a API troca a recorrência: `openId` é a que fica aberta na tela. */
  onSaved: (openId: string, message: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const canChoose = entry !== null && isUntouched(entry);
  const [scope, setScope] = useState<Scope>(entry ? "one" : "future");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saved = entry ?? recurrence;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const amount = parseCents(field("amount"));
    if (amount === null) return setError(text.badAmount);
    const changes = changesFrom(saved, {
      amount,
      accountId: field("accountId"),
      categoryId: field("categoryId") || null,
      description: field("description") || null,
    });
    if (Object.keys(changes).length === 0) return setError(text.noChanges);

    setBusy(true);
    if (entry && scope === "one") {
      const result = await client.updateOne(entry.id, { version: entry.version, ...changes });
      setBusy(false);
      if (!result.ok) return setError(result.message);
      return onSaved(recurrence.id, text.savedOne(brDate(from)));
    }
    const result = await client.updateFuture(recurrence.id, {
      version: recurrence.version,
      from,
      ...changes,
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(result.value.id, text.savedFuture(brDate(from)));
  }

  return (
    <form
      className={`auth-form ${styles.form} ${styles.edit}`}
      method="post"
      noValidate
      onSubmit={(event) => void submit(event)}
      onInput={() => setError("")}
      aria-label={text.editTitle(name, brDate(from))}
      aria-describedby={error ? `${id}-error` : undefined}
    >
      {canChoose ? (
        <fieldset className={styles.choices}>
          <legend>{text.scope}</legend>
          {(["one", "future"] as const).map((option) => (
            <label key={option} className={styles.choice}>
              <input
                type="radio"
                name="scope"
                value={option}
                checked={scope === option}
                onChange={() => setScope(option)}
              />
              {option === "one" ? text.scopeOne : text.scopeFuture}
            </label>
          ))}
          {scope === "future" && <small>{text.scopeFutureHint}</small>}
        </fieldset>
      ) : (
        <p className="muted">{entry ? text.onlyOne : text.onlyFuture}</p>
      )}
      <TemplateFields
        kind={recurrence.kind}
        accounts={accounts}
        categories={categories}
        saved={saved}
      />
      {error && (
        <p id={`${id}-error`} className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy}>
          {busy ? text.saving : text.save}
        </button>
        <button type="button" className={styles.button} disabled={busy} onClick={onCancel}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}
