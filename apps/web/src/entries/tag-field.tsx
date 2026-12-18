"use client";

import { useId } from "react";
import type { TagOption } from "./client";
import { entriesCopy as text } from "./copy";
import styles from "./entries.module.css";

// Tags livres no lançamento (M3-19, RF-LAN-09): a pessoa escreve o nome; se a tag já existe, ela é
// escolhida, senão é criada. O formulário guarda só os ids.

/** Limite de tags por lançamento na API. */
export const maxTags = 10;

/** A mesma regra da API: espaços repetidos e maiúsculas não criam outra tag. */
const tagKey = (name: string) => name.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase();

export const findTag = (tags: TagOption[], name: string) =>
  tags.find((tag) => tagKey(tag.name) === tagKey(name));

export function TagField({
  tags,
  selected,
  name,
  disabled,
  onName,
  onAdd,
  onRemove,
}: {
  tags: TagOption[];
  selected: string[];
  /** O que está escrito no campo e ainda não virou tag. */
  name: string;
  disabled: boolean;
  onName: (name: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
}) {
  const listId = useId();
  const chosen = tags.filter((tag) => selected.includes(tag.id));
  return (
    <div className={styles.tags}>
      <label>
        {text.tags}
        <input
          list={listId}
          maxLength={40}
          autoComplete="off"
          placeholder={text.tagsPlaceholder}
          value={name}
          onChange={(event) => onName(event.target.value)}
          onKeyDown={(event) => {
            // Enter aqui põe a tag, em vez de salvar o lançamento pela metade.
            if (event.key !== "Enter" || !name.trim()) return;
            event.preventDefault();
            if (!disabled) onAdd();
          }}
        />
      </label>
      <datalist id={listId}>
        {tags
          .filter((tag) => !selected.includes(tag.id))
          .map((tag) => (
            <option key={tag.id} value={tag.name} />
          ))}
      </datalist>
      <button
        type="button"
        className={styles.button}
        disabled={disabled || !name.trim()}
        onClick={onAdd}
      >
        {text.tagAdd}
      </button>
      {chosen.length > 0 && (
        <ul className={styles.chosenTags} aria-label={text.tagsChosen}>
          {chosen.map((tag) => (
            <li key={tag.id}>
              <button
                type="button"
                className={styles.button}
                aria-label={text.tagRemove(tag.name)}
                onClick={() => onRemove(tag.id)}
              >
                {tag.name} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
