"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "../components";
import { categoriesClient, type CategoryKind, type CategoryView } from "./client";
import { categoriesCopy as text } from "./copy";
import { CategoryForm, type FormMode } from "./category-form";
import { colorLabel, glyphOf } from "./look";
import styles from "./categories.module.css";

// Tela de categorias (M2-16): a lista de gastos e de entradas com subcategorias (RF-CAT-01, 03),
// recolhidas (#353): tocar na linha abre as ações dela e, na principal, as subcategorias. Dá para
// criar, renomear, trocar ícone e cor, ocultar e mostrar de novo (RF-CAT-02). Usa as rotas do M2-02.

/** Onde o formulário abre: embaixo da categoria editada, da principal que ganha filha, ou no fim da lista. */
type OpenForm = { mode: FormMode; anchor: string };

const anchorOf = (mode: FormMode) =>
  mode.type === "edit"
    ? `edit:${mode.category.id}`
    : mode.parent
      ? `child:${mode.parent.id}`
      : `new:${mode.kind}`;

function countHidden(list: CategoryView[]): number {
  return list.reduce(
    (total, c) => total + (c.hidden ? 1 : 0) + c.children.filter((k) => k.hidden).length,
    0,
  );
}

export function Categories() {
  const client = useMemo(() => categoriesClient(), []);
  const [categories, setCategories] = useState<CategoryView[] | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [form, setForm] = useState<OpenForm | null>(null);
  /** Linhas abertas, com as ações à vista. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.list();
    if (!result.ok) return setError(result.message);
    setCategories(result.value);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function retry() {
    setError("");
    setBusy(true);
    await load();
    setBusy(false);
  }

  function open(mode: FormMode) {
    setStatus("");
    setError("");
    setForm({ mode, anchor: anchorOf(mode) });
  }

  async function saved(message: string) {
    setForm(null);
    setError("");
    setStatus(message);
    await load();
  }

  async function toggleHidden(category: CategoryView) {
    setBusy(true);
    const result = await client.update(category.id, {
      version: category.version,
      hidden: !category.hidden,
    });
    setBusy(false);
    if (!result.ok) {
      setStatus("");
      setError(result.message);
      // Mudou em outro aparelho: traz a versão nova para a pessoa tentar de novo.
      return load();
    }
    setError("");
    setStatus(result.value.hidden ? text.hidden(result.value.name) : text.shown(result.value.name));
    await load();
  }

  function toggle(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  const formAt = (anchor: string) =>
    form?.anchor === anchor ? (
      <CategoryForm
        key={anchor}
        client={client}
        mode={form.mode}
        onSaved={(_, message) => void saved(message)}
        onCancel={() => setForm(null)}
      />
    ) : null;

  function row(category: CategoryView, parent?: CategoryView, childCount = 0) {
    const isOpen = expanded.has(category.id);
    const glyph = glyphOf(category.icon);
    const color = colorLabel(category.color);
    return (
      <div
        className={category.hidden ? `${styles.row} ${styles.hiddenRow}` : styles.row}
        style={category.color ? { borderLeftColor: category.color } : undefined}
      >
        <button
          type="button"
          className={styles.rowName}
          aria-expanded={isOpen}
          onClick={() => toggle(category.id)}
        >
          {glyph && (
            <span aria-hidden="true" className={styles.glyph}>
              {glyph}
            </span>
          )}
          <strong>{category.name}</strong>
          {color && <span className={styles.srOnly}>, cor {color}</span>}
          {category.hidden && (
            <span className={styles.tag} title={text.hiddenHint}>
              {text.hiddenTag}
            </span>
          )}
          {childCount > 0 && <small>{text.childCount(childCount)}</small>}
          <span aria-hidden="true" className={styles.chevron}>
            {isOpen ? "−" : "+"}
          </span>
        </button>
        {isOpen && (
          <div className={styles.rowActions}>
            <button
              type="button"
              className={styles.small}
              aria-label={text.editLabel(category.name)}
              onClick={() => open({ type: "edit", category })}
            >
              {text.edit}
            </button>
            <button
              type="button"
              className={styles.small}
              disabled={busy}
              aria-label={
                category.hidden ? text.showLabel(category.name) : text.hideLabel(category.name)
              }
              onClick={() => void toggleHidden(category)}
            >
              {category.hidden ? text.show : text.hide}
            </button>
            {!parent && (
              <button
                type="button"
                className={styles.small}
                aria-label={text.addChildLabel(category.name)}
                onClick={() => open({ type: "new", kind: category.kind, parent: category })}
              >
                {text.addChild}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  function section(kind: CategoryKind) {
    const list = (categories ?? []).filter((c) => c.kind === kind && (showHidden || !c.hidden));
    return (
      <Card title={kind === "expense" ? text.expense : text.income} variant="full">
        {list.length === 0 ? (
          <p className="muted">{text.empty}</p>
        ) : (
          <ul className={styles.list}>
            {list.map((category) => {
              const children = category.children.filter((k) => showHidden || !k.hidden);
              return (
                <li key={category.id}>
                  {row(category, undefined, children.length)}
                  {formAt(`edit:${category.id}`)}
                  {expanded.has(category.id) &&
                    (children.length > 0 || form?.anchor === `child:${category.id}`) && (
                      <ul className={styles.children}>
                        {children.map((child) => (
                          <li key={child.id}>
                            {row(child, category)}
                            {formAt(`edit:${child.id}`)}
                          </li>
                        ))}
                        {form?.anchor === `child:${category.id}` && (
                          <li>{formAt(`child:${category.id}`)}</li>
                        )}
                      </ul>
                    )}
                </li>
              );
            })}
          </ul>
        )}
        {formAt(`new:${kind}`) ?? (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primary}
              onClick={() => open({ type: "new", kind })}
            >
              {text.addMain(kind)}
            </button>
          </div>
        )}
      </Card>
    );
  }

  const hiddenCount = categories ? countHidden(categories) : 0;

  return (
    <>
      <p>{text.intro}</p>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.status} role="status">
        {status}
      </p>
      {categories === null && error ? (
        // O primeiro carregamento falhou: sai o "Carregando…" e fica um jeito de tentar de novo.
        <button type="button" className={styles.small} onClick={retry} disabled={busy}>
          {text.retry}
        </button>
      ) : categories === null ? (
        <p className="muted">{text.loading}</p>
      ) : (
        <>
          {hiddenCount > 0 && (
            <label className={styles.toggle}>
              <input
                type="checkbox"
                checked={showHidden}
                onChange={(event) => setShowHidden(event.target.checked)}
              />
              {text.showHidden(hiddenCount)}
            </label>
          )}
          <div className={`grid ${styles.grid}`}>
            {section("expense")}
            {section("income")}
          </div>
        </>
      )}
    </>
  );
}
