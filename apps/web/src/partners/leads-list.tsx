"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "../components";
import { partnerClient, type PartnerLead } from "./client";
import { partnerCopy as text } from "./copy";
import { LeadDetails } from "./lead-details";
import styles from "./partners.module.css";

/** "Quem recebeu meus dados" (M4-13, RNF-SEG-33): todos os pedidos, também os revogados. */
export function LeadsList() {
  const client = useMemo(() => partnerClient(), []);
  const [leads, setLeads] = useState<PartnerLead[] | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    const result = await client.list();
    if (!result.ok) return setError(result.message);
    setError("");
    setLeads(result.value);
  }, [client]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <p>{text.listIntro}</p>
      {error && (
        <div className={styles.request}>
          <p className={styles.error} role="alert">
            {error}
          </p>
          <button type="button" className={styles.button} onClick={() => void load()}>
            {text.retryLoad}
          </button>
        </div>
      )}
      {leads === null ? (
        !error && <p className="muted">{text.loading}</p>
      ) : leads.length === 0 ? (
        <p>{text.empty}</p>
      ) : (
        <ul className={styles.leads}>
          {leads.map((lead) => (
            <li key={lead.id}>
              <Card title={lead.partner.name}>
                <LeadDetails
                  lead={lead}
                  client={client}
                  onRevoked={(revoked) => {
                    setLeads((items) =>
                      (items ?? []).map((item) => (item.id === revoked.id ? revoked : item)),
                    );
                    setStatus(text.revoked);
                  }}
                />
                {lead.status === "failed" && lead.revokedAt === null && <p>{text.retryWhere}</p>}
              </Card>
            </li>
          ))}
        </ul>
      )}
      <p aria-live="polite" className={styles.status}>
        {status}
      </p>
      <Link className="auth-link" href="/planejar">
        {text.openPlan}
      </Link>
    </>
  );
}
