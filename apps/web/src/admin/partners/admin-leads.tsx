"use client";

import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Card } from "../../components";
import styles from "../admin.module.css";
import { useAdmin } from "../admin-panel";
import {
  leadStatuses,
  manualStatuses,
  partnersClient,
  type AdminLead,
  type LeadFilter,
  type LeadStatus,
  type ManualStatus,
} from "./client";
import { leadStatusLabels, partnersCopy, pathLabels } from "./copy";
import { instant } from "./format";

const text = partnersCopy.leads;

type List =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; items: AdminLead[]; nextCursor: string | null };

/** Encaminhamentos a parceiros (RF-ADM-03): lista com filtro por estado e parceiro, e mudar o estado. */
export function AdminLeads() {
  const { closedBy } = useAdmin();
  const client = useMemo(() => partnersClient(), []);
  const [filter, setFilter] = useState<LeadFilter>({});
  const [list, setList] = useState<List>({ phase: "loading" });
  const [partners, setPartners] = useState<{ id: string; name: string }[]>([]);
  const [more, setMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  // Rótulo fora do campo: dentro dele, o nome do campo levaria junto a opção escolhida.
  const statusId = useId();
  const partnerFieldId = useId();

  const load = useCallback(
    async (current: LeadFilter) => {
      setList({ phase: "loading" });
      const result = await client.listLeads(current);
      if (result.ok)
        setList({ phase: "ready", items: result.items, nextCursor: result.nextCursor });
      else if (!closedBy(result)) setList({ phase: "error", message: result.message });
    },
    [client, closedBy],
  );

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  useEffect(() => {
    void client.listPartners().then((result) => {
      if (result.ok) setPartners(result.items.map(({ id, name }) => ({ id, name })));
      else closedBy(result);
    });
  }, [client, closedBy]);

  async function loadMore() {
    if (list.phase !== "ready" || !list.nextCursor) return;
    setMore(true);
    setMoreError("");
    const result = await client.listLeads({ ...filter, cursor: list.nextCursor });
    setMore(false);
    if (result.ok) {
      setList({
        phase: "ready",
        items: [...list.items, ...result.items],
        nextCursor: result.nextCursor,
      });
    } else if (!closedBy(result)) setMoreError(result.message);
  }

  function replace(lead: AdminLead) {
    setList((current) =>
      current.phase === "ready"
        ? { ...current, items: current.items.map((item) => (item.id === lead.id ? lead : item)) }
        : current,
    );
  }

  return (
    <>
      <h1>{text.title}</h1>
      <p className="muted">{text.intro}</p>
      <Card title={text.filters} variant="full">
        <div className={styles.filters}>
          <div className={styles.field}>
            <label htmlFor={statusId}>{text.status}</label>
            <select
              id={statusId}
              value={filter.status ?? ""}
              onChange={({ currentTarget }) => {
                const status = leadStatuses.find((item) => item === currentTarget.value);
                setFilter(({ partnerId }) => ({ partnerId, status }));
              }}
            >
              <option value="">{text.all}</option>
              {leadStatuses.map((status) => (
                <option key={status} value={status}>
                  {leadStatusLabels[status]}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.field}>
            <label htmlFor={partnerFieldId}>{text.partner}</label>
            <select
              id={partnerFieldId}
              value={filter.partnerId ?? ""}
              onChange={({ currentTarget }) => {
                const partnerId = currentTarget.value || undefined;
                setFilter(({ status }) => ({ status, partnerId }));
              }}
            >
              <option value="">{text.all}</option>
              {partners.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {list.phase === "loading" && <p className="muted">{partnersCopy.loading}</p>}
      {list.phase === "error" && (
        <>
          <p className="card-error" role="alert">
            {list.message}
          </p>
          <button type="button" className={styles.button} onClick={() => void load(filter)}>
            {partnersCopy.retry}
          </button>
        </>
      )}
      {list.phase === "ready" && (
        <>
          <p className="muted" role="status">
            {list.items.length === 0 ? text.empty : text.count(list.items.length)}
          </p>
          <ul className={styles.list} aria-label={text.title}>
            {list.items.map((lead) => (
              <LeadItem key={lead.id} lead={lead} onChange={replace} />
            ))}
          </ul>
          {moreError && (
            <p className="card-error" role="alert">
              {moreError}
            </p>
          )}
          {list.nextCursor && (
            <button
              type="button"
              className={styles.button}
              disabled={more}
              onClick={() => void loadMore()}
            >
              {more ? partnersCopy.loading : text.more}
            </button>
          )}
        </>
      )}
    </>
  );
}

function LeadItem({ lead, onChange }: { lead: AdminLead; onChange: (lead: AdminLead) => void }) {
  const { closedBy } = useAdmin();
  const client = useMemo(() => partnersClient(), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const created = instant(lead.createdAt);
  const selectId = `estado-${lead.id}`;

  async function change(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("status");
    const next = manualStatuses.find((item) => item === value);
    if (!next) return;
    setBusy(true);
    setError("");
    setStatus("");
    const result = await client.changeLeadStatus(lead.id, next);
    setBusy(false);
    if (result.ok) {
      setStatus(
        result.lead.status === lead.status
          ? text.unchanged
          : text.changed(leadStatusLabels[result.lead.status]),
      );
      onChange(result.lead);
    } else if (!closedBy(result)) setError(result.message);
    // Em caso de erro, o estado escolhido continua no campo.
  }

  return (
    <li className={styles.item}>
      <h2 className={styles.itemTitle}>
        {lead.partner.name}
        <span className={styles.badge}>{leadStatusLabels[lead.status]}</span>
      </h2>
      <dl className="data-facts">
        <dt>{text.path}</dt>
        <dd>{pathLabels[lead.path] ?? lead.path}</dd>
        <dt>{text.createdAt}</dt>
        <dd>{created}</dd>
        {lead.sentAt && (
          <>
            <dt>{text.sentAt}</dt>
            <dd>{instant(lead.sentAt)}</dd>
          </>
        )}
        {lead.closedAt && (
          <>
            <dt>{text.closedAt}</dt>
            <dd>{instant(lead.closedAt)}</dd>
          </>
        )}
      </dl>
      {lead.revoked && <p className="muted">{text.revoked}</p>}
      {lead.sentAt === null ? (
        <p className="muted">{text.notSent}</p>
      ) : (
        <form
          className={styles.inline}
          method="post"
          aria-label={text.changeLabel(lead.partner.name, created)}
          onSubmit={(event) => void change(event)}
          onInput={() => setError("")}
        >
          <label htmlFor={selectId}>{text.newStatus}</label>
          <select
            id={selectId}
            name="status"
            defaultValue={
              manualStatuses.includes(lead.status as ManualStatus) ? lead.status : "sent"
            }
            aria-describedby={`${selectId}-dica`}
          >
            {manualStatuses.map((item: LeadStatus) => (
              <option key={item} value={item}>
                {leadStatusLabels[item]}
              </option>
            ))}
          </select>
          <button type="submit" className={styles.button} disabled={busy}>
            {busy ? partnersCopy.saving : text.change}
          </button>
          <small id={`${selectId}-dica`} className="muted">
            {text.closesHint}
          </small>
          {error && (
            <p className="card-error" role="alert">
              {error}
            </p>
          )}
          <p className="auth-status" role="status">
            {status}
          </p>
        </form>
      )}
    </li>
  );
}
