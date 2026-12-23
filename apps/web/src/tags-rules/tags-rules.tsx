"use client";

import { MAX_TAG_NAME, normalizePattern, tagName } from "@rumo/tipos";
import type { RuleView, TagView } from "@rumo/tipos";
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { categoriesClient, type CategoryView } from "../categories/client";
import { Card } from "../components";
import { tagsRulesClient, type TagsRulesClient } from "./client";
import { tagsRulesCopy as text } from "./copy";
import styles from "./tags-rules.module.css";

// Tela de tags e regras de categoria (M3-31, RF-LAN-09 e 11): renomear e apagar tags, mudar o texto ou
// a categoria de uma regra e apagar regras. Criar fica onde já existe: tag no formulário de lançamento
// e regra na prévia da importação. Usa as rotas do M3-17 e do M3-19.

type Data = { tags: TagView[]; rules: RuleView[]; categories: CategoryView[] };
/** O que está aberto: um formulário ou uma confirmação, sempre de um item só. */
type Open =
  | { type: "rename-tag"; id: string }
  | { type: "remove-tag"; id: string }
  | { type: "edit-rule"; id: string }
  | { type: "remove-rule"; id: string };

const flatten = (list: CategoryView[]) => list.flatMap((c) => [c, ...c.children]);

export function TagsRules() {
  const [client, setClient] = useState<TagsRulesClient | null>(null);
  const categories = useMemo(() => categoriesClient(), []);
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void tagsRulesClient().then(setClient);
  }, []);

  const load = useCallback(async () => {
    if (!client) return;
    const [tags, rules, cats] = await Promise.all([
      client.tags(),
      client.rules(),
      categories.list(),
    ]);
    if (!tags.ok) return setError(tags.message);
    if (!rules.ok) return setError(rules.message);
    if (!cats.ok) return setError(cats.message);
    setData({ tags: tags.value, rules: rules.value, categories: cats.value });
  }, [client, categories]);

  useEffect(() => {
    void load();
  }, [load]);

  const byId = useMemo(
    () => new Map(flatten(data?.categories ?? []).map((c) => [c.id, c])),
    [data],
  );

  function toggle(next: Open) {
    setStatus("");
    setError("");
    setOpen(open?.type === next.type && open.id === next.id ? null : next);
  }

  async function retry() {
    setError("");
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function done(message: string) {
    setOpen(null);
    setError("");
    setStatus(message);
    await load();
  }

  async function failed(message: string) {
    setStatus("");
    setError(message);
    // Pode ter mudado em outro aparelho: traz a versão nova para a pessoa tentar de novo.
    await load();
  }

  async function removeTag(tag: TagView) {
    if (!client) return;
    setBusy(true);
    const result = await client.removeTag(tag.id);
    setBusy(false);
    if (!result.ok) return failed(result.message);
    await done(text.tagRemoved(tag.name));
  }

  async function removeRule(rule: RuleView) {
    if (!client) return;
    setBusy(true);
    const result = await client.removeRule(rule.id);
    setBusy(false);
    if (!result.ok) return failed(result.message);
    await done(text.ruleRemoved(rule.pattern));
  }

  const isOpen = (type: Open["type"], id: string) => open?.type === type && open.id === id;

  function confirm(question: string, hint: string, onYes: () => void) {
    return (
      <div className={styles.confirm} role="group" aria-label={question}>
        <strong>{question}</strong>
        <p>{hint}</p>
        <div className={styles.actions}>
          <button type="button" className={styles.danger} disabled={busy} onClick={onYes}>
            {text.removeConfirm}
          </button>
          <button
            type="button"
            className={styles.button}
            disabled={busy}
            autoFocus
            onClick={() => setOpen(null)}
          >
            {text.cancel}
          </button>
        </div>
      </div>
    );
  }

  function tagsCard(tags: TagView[]) {
    return (
      <Card title={text.tags} variant="full">
        {tags.length === 0 ? (
          <p className="muted">{text.tagsEmpty}</p>
        ) : (
          <ul className={styles.list}>
            {tags.map((tag) => (
              <li key={tag.id}>
                <div className={styles.row}>
                  <div className={styles.rowText}>
                    <strong>{tag.name}</strong>
                    <span className="muted">{text.tagUses(tag.entryCount)}</span>
                  </div>
                  <div className={styles.rowActions}>
                    <button
                      type="button"
                      className={styles.small}
                      aria-expanded={isOpen("rename-tag", tag.id)}
                      aria-label={text.renameLabel(tag.name)}
                      onClick={() => toggle({ type: "rename-tag", id: tag.id })}
                    >
                      {text.rename}
                    </button>
                    <button
                      type="button"
                      className={styles.small}
                      aria-expanded={isOpen("remove-tag", tag.id)}
                      aria-label={text.removeTagLabel(tag.name)}
                      onClick={() => toggle({ type: "remove-tag", id: tag.id })}
                    >
                      {text.remove}
                    </button>
                  </div>
                </div>
                {isOpen("rename-tag", tag.id) && client && (
                  <RenameTagForm
                    client={client}
                    tag={tag}
                    onSaved={(name) => void done(text.tagRenamed(name))}
                    onCancel={() => setOpen(null)}
                  />
                )}
                {isOpen("remove-tag", tag.id) &&
                  confirm(
                    text.removeTagQuestion(tag.name),
                    text.removeTagHint(tag.entryCount),
                    () => void removeTag(tag),
                  )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }

  function rulesCard(rules: RuleView[], all: CategoryView[]) {
    return (
      <Card title={text.rules} variant="full">
        <p className="muted">{text.rulesHint}</p>
        {rules.length === 0 ? (
          <p className="muted">{text.rulesEmpty}</p>
        ) : (
          <ul className={styles.list}>
            {rules.map((rule) => {
              const category = byId.get(rule.categoryId);
              const categoryName = !category
                ? text.unknownCategory
                : category.hidden
                  ? text.hiddenCategory(category.name)
                  : category.name;
              return (
                <li key={rule.id}>
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>{text.ruleText(rule.pattern)}</strong>
                      <span>{text.ruleCategory(categoryName)}</span>
                      {category?.hidden && (
                        <span className={styles.warning}>{text.hiddenCategoryHint}</span>
                      )}
                    </div>
                    <div className={styles.rowActions}>
                      <button
                        type="button"
                        className={styles.small}
                        aria-expanded={isOpen("edit-rule", rule.id)}
                        aria-label={text.editRuleLabel(rule.pattern)}
                        onClick={() => toggle({ type: "edit-rule", id: rule.id })}
                      >
                        {text.edit}
                      </button>
                      <button
                        type="button"
                        className={styles.small}
                        aria-expanded={isOpen("remove-rule", rule.id)}
                        aria-label={text.removeRuleLabel(rule.pattern)}
                        onClick={() => toggle({ type: "remove-rule", id: rule.id })}
                      >
                        {text.remove}
                      </button>
                    </div>
                  </div>
                  {isOpen("edit-rule", rule.id) && client && (
                    <EditRuleForm
                      client={client}
                      rule={rule}
                      categories={all}
                      onSaved={(pattern) => void done(text.ruleSaved(pattern))}
                      onCancel={() => setOpen(null)}
                    />
                  )}
                  {isOpen("remove-rule", rule.id) &&
                    confirm(
                      text.removeRuleQuestion(rule.pattern),
                      text.removeRuleHint,
                      () => void removeRule(rule),
                    )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    );
  }

  return (
    <>
      <p>{text.intro}</p>
      {client?.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>
      {data === null && error ? (
        // O primeiro carregamento falhou: sai o "Carregando…" e fica um jeito de tentar de novo.
        <button type="button" className={styles.small} onClick={retry} disabled={busy}>
          {text.retry}
        </button>
      ) : data === null ? (
        <p className="muted">{text.loading}</p>
      ) : (
        <div className={`grid ${styles.grid}`}>
          {tagsCard(data.tags)}
          {rulesCard(data.rules, data.categories)}
        </div>
      )}
    </>
  );
}

function RenameTagForm({
  client,
  tag,
  onSaved,
  onCancel,
}: {
  client: TagsRulesClient;
  tag: TagView;
  onSaved: (name: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(tag.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const clean = tagName(name);
    if (clean === "") return setError(text.noTagName);
    if (clean.length > MAX_TAG_NAME) return setError(text.longTagName);
    if (clean === tag.name) return setError(text.noChange);
    setBusy(true);
    const result = await client.renameTag(tag.id, tag.version, clean);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(result.value.name);
  }

  return (
    <form
      className={styles.form}
      aria-label={text.renameTitle(tag.name)}
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <h3>{text.renameTitle(tag.name)}</h3>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <label htmlFor={`${id}-name`}>{text.tagName}</label>
      <input
        id={`${id}-name`}
        value={name}
        maxLength={60}
        autoFocus
        aria-describedby={`${id}-hint`}
        onChange={(event) => setName(event.target.value)}
      />
      <span id={`${id}-hint`} className="muted">
        {text.tagNameHint}
      </span>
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

function EditRuleForm({
  client,
  rule,
  categories,
  onSaved,
  onCancel,
}: {
  client: TagsRulesClient;
  rule: RuleView;
  categories: CategoryView[];
  onSaved: (pattern: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [pattern, setPattern] = useState(rule.pattern);
  const [categoryId, setCategoryId] = useState(rule.categoryId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const normalized = normalizePattern(pattern);

  // Só as categorias visíveis podem receber regra; a atual fica na lista mesmo oculta, para não
  // trocar sozinha quando a pessoa só quer mudar o texto.
  const options = (kind: "expense" | "income") =>
    categories
      .filter((c) => c.kind === kind)
      .flatMap((c) => [
        { category: c, label: c.name },
        ...c.children.map((k) => ({ category: k, label: `${c.name} › ${k.name}` })),
      ])
      .filter(({ category }) => !category.hidden || category.id === rule.categoryId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (normalized.length < 2) return setError(text.shortPattern);
    const changes = {
      ...(normalized === rule.pattern ? {} : { pattern }),
      ...(categoryId === rule.categoryId ? {} : { categoryId }),
    };
    if (Object.keys(changes).length === 0) return setError(text.noChange);
    setBusy(true);
    const result = await client.updateRule(rule.id, { version: rule.version, ...changes });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    onSaved(result.value.pattern);
  }

  return (
    <form
      className={styles.form}
      aria-label={text.editRuleTitle(rule.pattern)}
      onSubmit={(event) => void submit(event)}
      noValidate
    >
      <h3>{text.editRuleTitle(rule.pattern)}</h3>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <label htmlFor={`${id}-pattern`}>{text.pattern}</label>
      <input
        id={`${id}-pattern`}
        value={pattern}
        maxLength={120}
        autoFocus
        aria-describedby={`${id}-hint ${id}-preview`}
        onChange={(event) => setPattern(event.target.value)}
      />
      <span id={`${id}-hint`} className="muted">
        {text.patternHint}
      </span>
      <span id={`${id}-preview`} className="muted" aria-live="polite">
        {normalized.length >= 2 && normalized !== pattern ? text.patternPreview(normalized) : ""}
      </span>
      <label htmlFor={`${id}-category`}>{text.category}</label>
      <select
        id={`${id}-category`}
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
      >
        <optgroup label={text.expenseGroup}>
          {options("expense").map(({ category, label }) => (
            <option key={category.id} value={category.id}>
              {category.hidden ? text.hiddenCategory(label) : label}
            </option>
          ))}
        </optgroup>
        <optgroup label={text.incomeGroup}>
          {options("income").map(({ category, label }) => (
            <option key={category.id} value={category.id}>
              {category.hidden ? text.hiddenCategory(label) : label}
            </option>
          ))}
        </optgroup>
      </select>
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
