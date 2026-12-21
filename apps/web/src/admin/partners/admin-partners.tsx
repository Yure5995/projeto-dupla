"use client";

import { todayInSaoPaulo } from "@rumo/motor";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Card } from "../../components";
import styles from "../admin.module.css";
import { useAdmin } from "../admin-panel";
import {
  partnersClient,
  type AdminPartner,
  type AdminTerms,
  type PartnerChange,
  type PartnerKind,
  type TermsInput,
} from "./client";
import { assetLabels, kindLabels, partnersCopy } from "./copy";
import { brl, civilDate, formatRate } from "./format";
import { readTerms, TermsFields } from "./terms-fields";

const text = partnersCopy.partners;

const keyPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type List =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: AdminPartner[] };

/** Parceiros, taxas e comissões com vigência (RF-ADM-04). */
export function AdminPartners() {
  const { closedBy } = useAdmin();
  const client = useMemo(() => partnersClient(), []);
  const [list, setList] = useState<List>({ phase: "loading" });
  const today = useMemo(() => todayInSaoPaulo(new Date()), []);

  const load = useCallback(async () => {
    setList({ phase: "loading" });
    const result = await client.listPartners();
    if (result.ok) setList({ phase: "ready", items: result.items });
    else if (!closedBy(result)) setList({ phase: "error", message: result.message });
  }, [client, closedBy]);

  useEffect(() => {
    void load();
  }, [load]);

  function put(partner: AdminPartner) {
    setList((current) => {
      if (current.phase !== "ready") return current;
      const exists = current.items.some((item) => item.id === partner.id);
      return {
        phase: "ready",
        items: exists
          ? current.items.map((item) => (item.id === partner.id ? partner : item))
          : [...current.items, partner],
      };
    });
  }

  return (
    <>
      <h1>{text.title}</h1>
      <p className="muted">{text.intro}</p>
      {list.phase === "loading" && <p className="muted">{partnersCopy.loading}</p>}
      {list.phase === "error" && (
        <>
          <p className="card-error" role="alert">
            {list.message}
          </p>
          <button type="button" className={styles.button} onClick={() => void load()}>
            {partnersCopy.retry}
          </button>
        </>
      )}
      {list.phase === "ready" && (
        <>
          {list.items.length === 0 && <p className="muted">{text.empty}</p>}
          {list.items.map((partner) => (
            <PartnerCard key={partner.id} partner={partner} today={today} onSaved={put} />
          ))}
        </>
      )}
      <NewPartner today={today} onCreated={put} />
    </>
  );
}

function situation(terms: AdminTerms, today: string) {
  if (terms.current) return text.current;
  return terms.validFrom > today ? text.future : text.past;
}

function PartnerCard({
  partner,
  today,
  onSaved,
}: {
  partner: AdminPartner;
  today: string;
  onSaved: (partner: AdminPartner) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const consortium = partner.kind === "consortium";

  return (
    <Card title={partner.name} variant="full">
      <dl className="data-facts">
        <dt>{text.key}</dt>
        <dd>{partner.key}</dd>
        <dt>{text.kind}</dt>
        <dd>{kindLabels[partner.kind]}</dd>
        <dt>{text.contact}</dt>
        <dd>{partner.contactEmail ?? text.noContact}</dd>
        <dt>{text.situation}</dt>
        <dd>
          {partner.active ? text.active : text.inactive}
          {partner.fictitious && <span className={styles.badge}>{text.fictitious}</span>}
        </dd>
      </dl>
      {partner.contactEmail && <p className="muted">{text.maskedContact}</p>}

      <div
        className={styles.tableWrap}
        role="region"
        aria-label={text.termsCaption(partner.name)}
        tabIndex={0}
      >
        <table className={styles.table}>
          <caption>{text.termsCaption(partner.name)}</caption>
          <thead>
            <tr>
              <th scope="col">{text.asset}</th>
              <th scope="col">{text.validFrom}</th>
              <th scope="col">{text.situation}</th>
              <th scope="col">{text.maxMonths}</th>
              <th scope="col">{text.commission}</th>
              {consortium ? (
                <>
                  <th scope="col">{text.adminFee}</th>
                  <th scope="col">{text.reserveFund}</th>
                </>
              ) : (
                <>
                  <th scope="col">{text.monthlyRate}</th>
                  <th scope="col">{text.upfrontFees}</th>
                  <th scope="col">{text.monthlyFees}</th>
                  <th scope="col">{text.iof}</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {partner.terms.map((terms) => (
              <tr key={terms.id} className={terms.current ? styles.current : undefined}>
                <th scope="row">{assetLabels[terms.assetKind]}</th>
                <td>{civilDate(terms.validFrom)}</td>
                <td>{situation(terms, today)}</td>
                <td>{text.months(terms.maxMonths)}</td>
                <td>{formatRate(terms.commissionRate)}</td>
                {consortium ? (
                  <>
                    <td>{formatRate(terms.adminFeeRate ?? 0)}</td>
                    <td>{formatRate(terms.reserveFundRate ?? 0)}</td>
                  </>
                ) : (
                  <>
                    <td>{formatRate(terms.monthlyRate ?? 0)}</td>
                    <td>{brl(terms.upfrontFees ?? 0)}</td>
                    <td>{brl(terms.monthlyFees ?? 0)}</td>
                    <td>{formatRate(terms.iofRate ?? 0)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.actions}>
        <button
          type="button"
          className={styles.button}
          aria-expanded={editing}
          onClick={() => setEditing((open) => !open)}
        >
          {text.edit}
        </button>
        <button
          type="button"
          className={styles.button}
          aria-expanded={adding}
          onClick={() => setAdding((open) => !open)}
        >
          {text.addTerms}
        </button>
      </div>
      {editing && (
        <EditPartner partner={partner} onSaved={onSaved} onClose={() => setEditing(false)} />
      )}
      {adding && <AddTerms partner={partner} today={today} onSaved={onSaved} />}
    </Card>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  return { busy, setBusy, error, setError, status, setStatus };
}

function FormFeedback({ error, status }: { error: string; status: string }) {
  return (
    <>
      {error && (
        <p className="card-error" role="alert">
          {error}
        </p>
      )}
      <p className="auth-status" role="status">
        {status}
      </p>
    </>
  );
}

function EditPartner({
  partner,
  onSaved,
  onClose,
}: {
  partner: AdminPartner;
  onSaved: (partner: AdminPartner) => void;
  onClose: () => void;
}) {
  const { closedBy } = useAdmin();
  const client = useMemo(() => partnersClient(), []);
  const form = useSubmit();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const change: PartnerChange = {};
    const name = String(data.get("name") ?? "").trim();
    if (!name) return form.setError(text.errors.name);
    if (name !== partner.name) change.name = name;
    const email = String(data.get("contactEmail") ?? "").trim();
    if (data.get("removeContact") === "on") change.contactEmail = null;
    else if (email) {
      if (!emailPattern.test(email)) return form.setError(text.errors.email);
      change.contactEmail = email;
    }
    const active = data.get("active") === "on";
    if (active !== partner.active) change.active = active;
    if (Object.keys(change).length === 0) return form.setError(text.nothingChanged);

    form.setBusy(true);
    form.setStatus("");
    const result = await client.updatePartner(partner.id, change);
    form.setBusy(false);
    if (result.ok) {
      onSaved(result.partner);
      form.setStatus(text.saved);
    } else if (!closedBy(result)) form.setError(result.message);
  }

  return (
    <form
      className={`auth-form card-form ${styles.form}`}
      method="post"
      aria-label={text.editTitle(partner.name)}
      onSubmit={(event) => void submit(event)}
      onInput={() => form.setError("")}
      noValidate
    >
      <h3>{text.editTitle(partner.name)}</h3>
      <label>
        {text.name}
        <input name="name" required maxLength={80} defaultValue={partner.name} />
      </label>
      <label>
        {text.newContact}
        <input
          name="contactEmail"
          type="email"
          maxLength={254}
          autoComplete="off"
          aria-describedby={`contato-${partner.id}`}
        />
      </label>
      <small id={`contato-${partner.id}`} className="muted">
        {text.newContactHint}
      </small>
      {partner.contactEmail && (
        <label className="auth-check">
          <input name="removeContact" type="checkbox" />
          {text.removeContact}
        </label>
      )}
      <label className="auth-check">
        <input name="active" type="checkbox" defaultChecked={partner.active} />
        {text.showInComparator}
      </label>
      <FormFeedback error={form.error} status={form.status} />
      <div className={styles.actions}>
        <button type="submit" disabled={form.busy}>
          {form.busy ? partnersCopy.saving : text.save}
        </button>
        <button type="button" onClick={onClose}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}

function AddTerms({
  partner,
  today,
  onSaved,
}: {
  partner: AdminPartner;
  today: string;
  onSaved: (partner: AdminPartner) => void;
}) {
  const { closedBy } = useAdmin();
  const client = useMemo(() => partnersClient(), []);
  const form = useSubmit();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const terms = readTerms(new FormData(element), partner.kind);
    if (!terms.ok) return form.setError(terms.message);
    form.setBusy(true);
    form.setStatus("");
    const result = await client.saveTerms(partner.id, terms.value);
    form.setBusy(false);
    if (result.ok) {
      onSaved(result.partner);
      form.setStatus(result.created ? text.termsCreated : text.termsUpdated);
      element.reset();
    } else if (!closedBy(result)) form.setError(result.message);
  }

  return (
    <form
      className={`auth-form card-form ${styles.form}`}
      method="post"
      aria-label={text.addTermsTitle(partner.name)}
      onSubmit={(event) => void submit(event)}
      onInput={() => form.setError("")}
      noValidate
    >
      <h3>{text.addTermsTitle(partner.name)}</h3>
      <p className="muted">{text.rateHint}</p>
      <TermsFields kind={partner.kind} today={today} />
      <FormFeedback error={form.error} status={form.status} />
      <button type="submit" disabled={form.busy}>
        {form.busy ? partnersCopy.saving : text.addTerms}
      </button>
    </form>
  );
}

function NewPartner({
  today,
  onCreated,
}: {
  today: string;
  onCreated: (partner: AdminPartner) => void;
}) {
  const { closedBy } = useAdmin();
  const client = useMemo(() => partnersClient(), []);
  const form = useSubmit();
  const [kind, setKind] = useState<PartnerKind>("consortium");
  const nextLine = useRef(1);
  const [lines, setLines] = useState<number[]>([0]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    const key = String(data.get("key") ?? "").trim();
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("contactEmail") ?? "").trim();
    if (!keyPattern.test(key) || key.length > 40) return form.setError(text.errors.key);
    if (!name) return form.setError(text.errors.name);
    if (email && !emailPattern.test(email)) return form.setError(text.errors.email);
    const terms: TermsInput[] = [];
    for (const [index, line] of lines.entries()) {
      const read = readTerms(data, kind, `linha${line}-`);
      if (!read.ok) return form.setError(`${text.termsLine(index + 1)}: ${read.message}`);
      terms.push(read.value);
    }

    form.setBusy(true);
    form.setStatus("");
    const result = await client.createPartner({
      key,
      kind,
      name,
      fictitious: data.get("fictitious") === "on",
      ...(email ? { contactEmail: email } : {}),
      terms,
    });
    form.setBusy(false);
    if (result.ok) {
      onCreated(result.partner);
      form.setStatus(text.created(result.partner.name));
      element.reset();
      const line = nextLine.current++;
      setLines([line]);
    } else if (!closedBy(result)) form.setError(result.message);
    // Em caso de erro, nada é apagado: a pessoa corrige só o que a mensagem diz.
  }

  return (
    <Card title={text.create} variant="full">
      <form
        className={`auth-form card-form ${styles.form}`}
        method="post"
        aria-label={text.create}
        onSubmit={(event) => void submit(event)}
        onInput={() => form.setError("")}
        noValidate
      >
        <label>
          {text.name}
          <input name="name" required maxLength={80} />
        </label>
        <label>
          {text.key}
          <input
            name="key"
            required
            maxLength={40}
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="parceiro-chave-dica"
          />
        </label>
        <small id="parceiro-chave-dica" className="muted">
          {text.keyHint}
        </small>
        <label>
          {text.kind}
          <select
            name="kind"
            value={kind}
            onChange={({ currentTarget }) =>
              setKind(currentTarget.value === "financing" ? "financing" : "consortium")
            }
          >
            <option value="consortium">{kindLabels.consortium}</option>
            <option value="financing">{kindLabels.financing}</option>
          </select>
        </label>
        <label>
          {text.contactOptional}
          <input name="contactEmail" type="email" maxLength={254} autoComplete="off" />
        </label>
        <label className="auth-check">
          <input name="fictitious" type="checkbox" aria-describedby="parceiro-ficticio-dica" />
          {text.fictitious}
        </label>
        <small id="parceiro-ficticio-dica" className="muted">
          {text.fictitiousHint}
        </small>
        <p className="muted">{text.rateHint}</p>
        {lines.map((line, index) => (
          <fieldset key={line} className={styles.fieldset}>
            <legend>{text.termsLine(index + 1)}</legend>
            <TermsFields kind={kind} prefix={`linha${line}-`} today={today} />
            {lines.length > 1 && (
              <button
                type="button"
                onClick={() => setLines((current) => current.filter((item) => item !== line))}
              >
                {text.removeLine(index + 1)}
              </button>
            )}
          </fieldset>
        ))}
        <button
          type="button"
          onClick={() => {
            const line = nextLine.current++;
            setLines((current) => [...current, line]);
          }}
        >
          {text.addLine}
        </button>
        <FormFeedback error={form.error} status={form.status} />
        <button type="submit" disabled={form.busy}>
          {form.busy ? partnersCopy.saving : text.createSubmit}
        </button>
      </form>
    </Card>
  );
}
