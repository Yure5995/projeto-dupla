"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { parseCents } from "../cards/cards";
import { Card, Money } from "../components";
import { netWorthClient, type NetWorthItem, type NetWorthView, type OwedLine } from "./client";
import { netWorthCopy as text } from "./copy";

// Patrimônio (M3-29): o que tem menos o que deve numa tela só (RF-PAT-01) e o cadastro de investimentos e
// bens com valor (RF-PAT-02). O valor de um item muda por ajuste, que fica no histórico da conta.

/** "R$ 45.000,00", "45000" ou "45.000,5" em centavos; `null` se não for um valor em reais. */
function parseValue(input: string): number | null {
  const amount = input.trim().replace(/^R\$\s*/, "");
  return /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(amount) ? parseCents(amount) : null;
}

function Line({ label, cents }: { label: string; cents: number }) {
  return (
    <li>
      {label}
      <Money cents={cents} />
    </li>
  );
}

function OwedList({ lines, fallback }: { lines: OwedLine[]; fallback: string }) {
  if (lines.length === 0) return null;
  return (
    <ul className="rows">
      {lines.map((line) => (
        <li key={line.id}>
          <span>
            {line.name ?? (line.kind ? (text.kinds[line.kind] ?? fallback) : fallback)}
            {line.estimated && <small className="muted"> ({text.estimated})</small>}
          </span>
          <Money cents={line.amount} />
        </li>
      ))}
    </ul>
  );
}

function Items({
  items,
  empty,
  busy,
  onValue,
  onArchive,
}: {
  items: NetWorthItem[];
  empty: string;
  busy: boolean;
  onValue: (item: NetWorthItem, value: number) => Promise<boolean>;
  onArchive: (item: NetWorthItem) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (items.length === 0) return <p>{empty}</p>;

  async function save(event: FormEvent<HTMLFormElement>, item: NetWorthItem) {
    event.preventDefault();
    const value = parseValue(String(new FormData(event.currentTarget).get("value") ?? ""));
    if (value === null) return setError(text.badValue);
    if (await onValue(item, value)) {
      setEditing(null);
      setError("");
    }
  }

  return (
    <ul className="rows">
      {items.map((item) => (
        <li key={item.id}>
          <span>{item.name}</span>
          <Money cents={item.value} />
          {editing === item.id ? (
            <form className="auth-form" onSubmit={(event) => void save(event, item)}>
              <label>
                {text.newValue(item.name)}
                <input
                  name="value"
                  inputMode="decimal"
                  required
                  placeholder={text.valuePlaceholder}
                />
              </label>
              {error && <p role="alert">{error}</p>}
              <button type="submit" disabled={busy}>
                {busy ? text.saving : text.saveValue}
              </button>
              <button type="button" onClick={() => setEditing(null)}>
                {text.cancel}
              </button>
            </form>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setEditing(item.id);
                }}
              >
                {text.updateValue}
              </button>
              <button type="button" disabled={busy} onClick={() => onArchive(item)}>
                {text.archive}
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function NetWorth() {
  const client = useMemo(() => netWorthClient(), []);
  const [view, setView] = useState<NetWorthView | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await client.overview();
    if (result.ok) {
      setView(result.value);
      setLoadError("");
    } else setLoadError(result.message);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const value = parseValue(String(data.get("value") ?? ""));
    const kind = data.get("kind") === "asset" ? "asset" : "investment";
    if (!name) return setError(text.badName);
    if (value === null) return setError(text.badValue);
    setBusy(true);
    const result = await client.create({ kind, name, value });
    if (result.ok) await load();
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    setStatus(text.saved(result.value.name));
    form.reset();
  }

  async function setValue(item: NetWorthItem, value: number) {
    setStatus("");
    setBusy(true);
    const result = await client.setValue(item, value);
    if (result.ok) await load();
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setError("");
    setStatus(text.valueSaved(item.name));
    return true;
  }

  async function archive(item: NetWorthItem) {
    setStatus("");
    setBusy(true);
    const result = await client.archive(item);
    if (result.ok) await load();
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    setStatus(text.archived(item.name));
  }

  if (loadError && !view)
    return (
      <>
        <p role="alert">{loadError}</p>
        <button type="button" onClick={() => void load()}>
          {text.retry}
        </button>
      </>
    );
  if (!view) return <p role="status">{text.loading}</p>;

  return (
    <>
      {client.mock && <p className="muted">{text.mockNotice}</p>}
      <p role="status">{status}</p>
      {error && <p role="alert">{error}</p>}
      <div className="grid">
        <Card title={text.summary} variant="hero">
          <Money cents={view.netWorth} className="total" />
          <p>
            <small>{text.summaryHint}</small>
          </p>
          {view.hasEstimates && (
            <p>
              <small>{text.estimateHint}</small>
            </p>
          )}
        </Card>
        <Card title={text.have}>
          <ul className="rows">
            <Line label={text.accounts} cents={view.have.accounts} />
            <Line label={text.investments} cents={view.have.investments} />
            <Line label={text.assets} cents={view.have.assets} />
            <Line label={text.total} cents={view.have.total} />
          </ul>
        </Card>
        <Card title={text.owe}>
          <ul className="rows">
            <Line label={text.cards} cents={view.owe.cards} />
            <Line label={text.debts} cents={view.owe.debts} />
            <Line label={text.negativeAccounts} cents={view.owe.negativeAccounts} />
            <Line label={text.total} cents={view.owe.total} />
          </ul>
          <OwedList lines={view.cards} fallback={text.cards} />
          <OwedList lines={view.debts} fallback={text.debts} />
        </Card>
        <Card title={text.investments}>
          <Items
            items={view.investments}
            empty={text.noInvestments}
            busy={busy}
            onValue={setValue}
            onArchive={(item) => void archive(item)}
          />
        </Card>
        <Card title={text.assets}>
          <Items
            items={view.assets}
            empty={text.noAssets}
            busy={busy}
            onValue={setValue}
            onArchive={(item) => void archive(item)}
          />
        </Card>
        <Card title={text.add} variant="full">
          <form
            className="auth-form"
            method="post"
            onSubmit={(event) => void add(event)}
            onInput={() => setError("")}
          >
            <label>
              {text.kind}
              <select name="kind" defaultValue="investment">
                <option value="investment">{text.kindInvestment}</option>
                <option value="asset">{text.kindAsset}</option>
              </select>
            </label>
            <label>
              {text.name}
              <input name="name" required maxLength={80} placeholder={text.namePlaceholder} />
            </label>
            <label>
              {text.value}
              <input
                name="value"
                inputMode="decimal"
                required
                placeholder={text.valuePlaceholder}
              />
            </label>
            <button type="submit" disabled={busy}>
              {busy ? text.saving : text.submit}
            </button>
          </form>
        </Card>
      </div>
    </>
  );
}
