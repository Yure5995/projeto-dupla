"use client";

import { useId, useState, type FormEvent } from "react";
import type { CategoriesClient, CategoryKind, CategoryView } from "./client";
import { categoriesCopy as text } from "./copy";
import { COLORS, ICONS } from "./look";
import styles from "./categories.module.css";

// Formulário de criar ou editar categoria (RF-CAT-02): nome, ícone e cor.
// Na edição manda só o que mudou, com a versão, para não sobrescrever outro aparelho.

export type FormMode =
  | { type: "new"; kind: CategoryKind; parent?: CategoryView }
  | { type: "edit"; category: CategoryView };

const MAX_NAME = 60;

export function CategoryForm({
  client,
  mode,
  onSaved,
  onCancel,
}: {
  client: CategoriesClient;
  mode: FormMode;
  onSaved: (category: CategoryView, message: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const current = mode.type === "edit" ? mode.category : null;
  const [name, setName] = useState(current?.name ?? "");
  const [icon, setIcon] = useState<string | null>(current?.icon ?? null);
  const [color, setColor] = useState<string | null>(current?.color ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const title =
    mode.type === "edit"
      ? text.formEdit(mode.category.name)
      : mode.parent
        ? text.formNewChild(mode.parent.name)
        : text.formNew(mode.kind);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "") return setError(text.noName);
    if (trimmed.length > MAX_NAME) return setError(text.longName);
    setBusy(true);
    const result =
      mode.type === "edit"
        ? await client.update(mode.category.id, {
            version: mode.category.version,
            ...(trimmed === mode.category.name ? {} : { name: trimmed }),
            ...(icon === mode.category.icon ? {} : { icon }),
            ...(color === mode.category.color ? {} : { color }),
          })
        : await client.create({
            name: trimmed,
            ...(mode.parent ? { parentId: mode.parent.id } : { kind: mode.kind }),
            ...(icon === null ? {} : { icon }),
            ...(color === null ? {} : { color }),
          });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(
      result.value,
      mode.type === "edit" ? text.saved(result.value.name) : text.created(result.value.name),
    );
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
      <h3>{title}</h3>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <label htmlFor={`${id}-name`}>{text.name}</label>
      <input
        id={`${id}-name`}
        value={name}
        maxLength={MAX_NAME}
        autoComplete="off"
        aria-describedby={`${id}-name-hint`}
        onChange={(event) => setName(event.target.value)}
        autoFocus
      />
      <small id={`${id}-name-hint`} className="muted">
        {text.nameHint}
      </small>

      <fieldset className={styles.choices}>
        <legend>{text.icon}</legend>
        <label className={styles.choice}>
          <input
            type="radio"
            name={`${id}-icon`}
            checked={icon === null}
            onChange={() => setIcon(null)}
          />
          <span>{text.noIcon}</span>
        </label>
        {ICONS.map((choice) => (
          <label key={choice.key} className={styles.choice}>
            <input
              type="radio"
              name={`${id}-icon`}
              checked={icon === choice.key}
              onChange={() => setIcon(choice.key)}
            />
            <span aria-hidden="true" className={styles.glyph}>
              {choice.glyph}
            </span>
            <span>{choice.label}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className={styles.choices}>
        <legend>{text.color}</legend>
        <label className={styles.choice}>
          <input
            type="radio"
            name={`${id}-color`}
            checked={color === null}
            onChange={() => setColor(null)}
          />
          <span>{text.noColor}</span>
        </label>
        {COLORS.map((choice) => (
          <label key={choice.value} className={styles.choice}>
            <input
              type="radio"
              name={`${id}-color`}
              checked={color?.toLowerCase() === choice.value.toLowerCase()}
              onChange={() => setColor(choice.value)}
            />
            <span
              aria-hidden="true"
              className={styles.swatch}
              style={{ background: choice.value }}
            />
            <span>{choice.label}</span>
          </label>
        ))}
      </fieldset>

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
