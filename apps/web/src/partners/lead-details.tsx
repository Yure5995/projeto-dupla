"use client";

import { formatBRL, todayInSaoPaulo } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import { useState } from "react";
import { brDate } from "../entries/money";
import type { DebtTotals, PartnerClient, PartnerLead } from "./client";
import { partnerCopy as text } from "./copy";
import styles from "./partners.module.css";

export const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));
const day = (instant: string) => brDate(todayInSaoPaulo(new Date(instant)));

export function debtsText(debts: DebtTotals): string {
  if (debts.count === 0) return text.noDebts;
  const { remainingPrincipal } = debts;
  return text.debtsValue(
    debts.count,
    brl(debts.monthlyPayment),
    remainingPrincipal === null ? null : brl(remainingPrincipal),
  );
}

/** Um pedido feito: o estado, o que foi enviado e o botão de revogar (RF-PAR-03, RNF-SEG-33). */
export function LeadDetails({
  lead,
  client,
  onRevoked,
}: {
  lead: PartnerLead;
  client: PartnerClient;
  onRevoked: (lead: PartnerLead) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { data, status } = lead;

  async function revoke() {
    setBusy(true);
    const result = await client.revoke(lead.id);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setError("");
    setConfirming(false);
    onRevoked(result.value);
  }

  return (
    <>
      {lead.partner.fictitious && <p className="muted">{text.fictitious}</p>}
      <div className={`${styles.state} ${status === "failed" ? styles.failed : ""}`}>
        <p>
          {text.statusLabel} <strong>{text.status[status].label}</strong>
        </p>
        {lead.revokedAt === null && <p>{text.status[status].hint}</p>}
      </div>
      <p className="muted">
        {lead.sentAt ? text.sentOn(day(lead.sentAt)) : text.askedOn(day(lead.createdAt))}
      </p>
      {lead.revokedAt && <p>{text.ended(day(lead.revokedAt))}</p>}
      <p className={styles.label}>{lead.sentAt ? text.sentData : text.triedData}</p>
      <ul className="rows">
        <li>
          <span>{text.name}</span>
          <strong>{data.name}</strong>
        </li>
        <li>
          <span>{text.contact}</span>
          <strong className={styles.value}>{data.contact}</strong>
        </li>
        <li>
          <span>{text.goalValue}</span>
          <strong>{brl(data.goalValue)}</strong>
        </li>
        {data.income !== null && (
          <li>
            <span>{text.income}</span>
            <strong>{brl(data.income)}</strong>
          </li>
        )}
        {data.debts !== null && (
          <li>
            <span>{text.debts}</span>
            <strong>{debtsText(data.debts)}</strong>
          </li>
        )}
      </ul>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {lead.revokedAt === null &&
        (confirming ? (
          <div className={styles.notice}>
            <p>{lead.revokeNotice}</p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => void revoke()}
              >
                {busy ? text.revoking : text.confirmRevoke}
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                {text.keep}
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              aria-label={text.revokeLabel(lead.partner.name)}
              onClick={() => setConfirming(true)}
            >
              {text.revoke}
            </button>
          </div>
        ))}
    </>
  );
}
