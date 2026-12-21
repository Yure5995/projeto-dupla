"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { diagnosisCopy as text } from "./copy";
import styles from "./diagnosis.module.css";

// Uma etapa com lista: o que já foi informado, os campos para mais um e os botões. "Continuar" com os campos
// preenchidos também adiciona, para ninguém perder o que digitou.

export type Read<T> = (field: (name: string) => string) => { item: T } | { error: string };

export function ItemForm<T>({
  hint,
  items,
  max,
  name,
  detail,
  value,
  read,
  onChange,
  onNext,
  onBack,
  children,
}: {
  hint: string;
  items: T[];
  max: number;
  name: (item: T) => string;
  detail: (item: T) => string;
  value: (item: T) => string;
  read: Read<T>;
  onChange: (items: T[]) => void;
  onNext: (items: T[]) => void;
  onBack: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const next = submitter?.value === "next";
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    // O tipo da dívida sempre vem escolhido, então não conta como preenchido.
    const typed = [...data.entries()].some(([key, v]) => key !== "kind" && String(v).trim() !== "");
    if (next && !typed) return onNext(items);
    if (items.length >= max) return setError(text.tooMany);
    const result = read(field);
    if ("error" in result) return setError(result.error);
    const list = [...items, result.item];
    if (next) return onNext(list);
    onChange(list);
    setStatus(text.added(name(result.item)));
    form.reset();
    form.querySelector<HTMLElement>("input")?.focus();
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={submit}
      onInput={() => setError("")}
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <p>{hint}</p>
      {items.length > 0 && (
        <ul className="rows">
          {items.map((item, index) => (
            // Itens não têm identidade própria e podem se repetir: a posição é a chave.
            <li key={index}>
              <span className={styles.name}>
                {name(item)}
                <br />
                <small>{detail(item)}</small>
              </span>
              <span className={styles.value}>
                <strong>{value(item)}</strong>
                <button
                  type="button"
                  className={styles.button}
                  aria-label={text.removeItem(name(item), value(item))}
                  onClick={(event) => {
                    // O botão some da tela: o foco vai para o primeiro campo, e não para o topo da página.
                    event.currentTarget.form
                      ?.querySelector<HTMLElement>(`.${styles.fields} input`)
                      ?.focus();
                    setError("");
                    setStatus(text.removed(name(item)));
                    onChange(items.filter((_, position) => position !== index));
                  }}
                >
                  {text.remove}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={`muted ${styles.status}`} aria-live="polite">
        {status}
      </p>
      <div className={styles.fields}>
        {children}
        {error && (
          <p id={`${id}-error`} className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" name="action" value="add" className={styles.button}>
          {text.add}
        </button>
      </div>
      <div className="guided-buttons">
        <button type="button" onClick={onBack}>
          {text.back}
        </button>
        <button type="submit" name="action" value="next">
          {text.next}
        </button>
      </div>
    </form>
  );
}
