"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { PlanView } from "../plans/client";
import { partnerClient, type LeadPreview, type Share } from "./client";
import { partnerCopy as text } from "./copy";
import { brl, debtsText, LeadDetails } from "./lead-details";
import styles from "./partners.module.css";

const nothingShared: Share = { income: false, debts: false };

/** O que a pessoa leu antes de autorizar. Se algo mudar, o aceite não vale mais. */
const whatWasRead = ({ planId, partner, data, consent }: LeadPreview) =>
  JSON.stringify([planId, partner, data, consent]);

// "Quero falar com um parceiro" no plano escolhido (M4-13, RF-PAR-01 a 03). Mostra cada dado com o valor
// antes do aceite; renda e dívidas começam desmarcadas (RNF-SEG-33). Nenhum valor sai daqui: a API busca
// os dados, e a tela confere na hora de enviar se ainda são os que a pessoa leu.
export function PartnerRequest({ plan, goalValue }: { plan: PlanView; goalValue: number }) {
  const client = useMemo(() => partnerClient(), []);
  const [preview, setPreview] = useState<LeadPreview | null>(null);
  const [opened, setOpened] = useState(false);
  const [share, setShare] = useState<Share>(nothingShared);
  const [accepted, setAccepted] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const read = useRef("");
  // Só vale a resposta da última leitura pedida.
  const request = useRef(0);

  /** Mostra o que veio. Devolve falso, e desmarca o aceite, quando não é mais o que a pessoa leu. */
  const show = useCallback((next: LeadPreview): boolean => {
    const same = read.current === whatWasRead(next);
    if (!same) setAccepted(false);
    if (next.data.income === null) setShare((current) => ({ ...current, income: false }));
    read.current = whatWasRead(next);
    setPreview(next);
    return same;
  }, []);

  const load = useCallback(async () => {
    const id = ++request.current;
    const result = await client.preview(plan, goalValue);
    if (id !== request.current) return;
    if (!result.ok) return setLoadError(result.message);
    setLoadError("");
    show(result.value);
  }, [client, plan, goalValue, show]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reload() {
    setBusy(true);
    await load();
    setBusy(false);
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setStatus("");
    if (!accepted) return setError(text.acceptFirst);
    setError("");
    setBusy(true);
    const id = ++request.current;
    const latest = await client.preview(plan, goalValue);
    if (id !== request.current) return setBusy(false);
    if (!latest.ok) {
      setBusy(false);
      return setError(latest.message);
    }
    if (!show(latest.value)) {
      setBusy(false);
      return setError(text.dataChanged);
    }
    const { planId, consent } = latest.value;
    const result = await client.send(
      { planId, accepted: true, consentVersion: consent.version, share },
      plan,
      goalValue,
    );
    if (result.ok) {
      setPreview({ ...latest.value, openLead: result.value });
      setAccepted(false);
      setShare(nothingShared);
      setOpened(false);
      setStatus(result.value.status === "sent" ? text.sent : text.alreadyAsked);
    } else {
      setError(result.message);
      // Falhou: a API diz se o pedido ficou aberto, para tentar de novo.
      await load();
    }
    setBusy(false);
  }

  if (!preview) {
    return loadError ? (
      <div className={styles.request}>
        <p className={styles.error} role="alert">
          {loadError}
        </p>
        <button
          type="button"
          className={styles.button}
          disabled={busy}
          onClick={() => void reload()}
        >
          {text.retryLoad}
        </button>
      </div>
    ) : (
      <p className="muted">{text.loading}</p>
    );
  }

  const { data, partner, openLead, partnerAvailable } = preview;
  const failed = openLead?.status === "failed";
  const canAsk = !openLead || failed;
  const formOpen = canAsk && (opened || failed);

  return (
    <div className={styles.request}>
      {openLead && (
        <section aria-labelledby="partner-lead-heading">
          <h3 id="partner-lead-heading">{partner.name}</h3>
          <LeadDetails
            key={openLead.id}
            lead={openLead}
            client={client}
            onRevoked={() => {
              setError("");
              setOpened(false);
              setStatus(text.revoked);
              void load();
            }}
          />
          {openLead.status === "sending" && (
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.button}
                disabled={busy}
                onClick={() => void reload()}
              >
                {text.refresh}
              </button>
            </div>
          )}
        </section>
      )}
      {!openLead && (
        <button
          type="button"
          className={formOpen ? styles.button : styles.primary}
          aria-expanded={formOpen}
          onClick={() => {
            setStatus("");
            setError("");
            setOpened(!opened);
          }}
        >
          {formOpen ? text.close : text.ask}
        </button>
      )}
      {formOpen && (
        <form className={styles.form} onSubmit={(event) => void send(event)} noValidate>
          <h3>{text.reviewHeading(partner.name)}</h3>
          {partner.fictitious && <p className="muted">{text.fictitious}</p>}
          {client.mock && <p className="muted">{text.mockNotice}</p>}
          <p>{text.review}</p>
          <p className={styles.label}>{text.always}</p>
          <ul className="rows">
            <li>
              <span>{text.name}</span>
              <strong>{data.name ?? "—"}</strong>
            </li>
            <li>
              <span>{text.contact}</span>
              <strong className={styles.value}>{data.contact}</strong>
            </li>
            <li>
              <span>{text.goalValue}</span>
              <strong>{brl(data.goalValue)}</strong>
            </li>
          </ul>
          <fieldset className={styles.optional}>
            <legend>{text.optional}</legend>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={share.income && data.income !== null}
                disabled={busy || data.income === null}
                onChange={(event) => setShare({ ...share, income: event.target.checked })}
              />
              <span>
                {text.income}
                <br />
                <strong>{data.income === null ? text.noIncome : brl(data.income)}</strong>
              </span>
            </label>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={share.debts}
                disabled={busy}
                onChange={(event) => setShare({ ...share, debts: event.target.checked })}
              />
              <span>
                {text.debts}
                <br />
                <strong>{debtsText(data.debts)}</strong>
              </span>
            </label>
          </fieldset>
          <p className={styles.notice}>{preview.consent.revokeNotice}</p>
          {!partnerAvailable ? (
            <p>{text.unavailable}</p>
          ) : data.name === null ? (
            <p>
              {text.nameMissing}{" "}
              <Link className={styles.link} href="/perfil">
                {text.fillName}
              </Link>
            </p>
          ) : (
            <>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={accepted}
                  disabled={busy}
                  onChange={(event) => setAccepted(event.target.checked)}
                />
                <span>{preview.consent.text}</span>
              </label>
              <div className={styles.actions}>
                <button type="submit" className={styles.primary} disabled={busy}>
                  {busy ? text.sending : failed ? text.sendAgain : text.send}
                </button>
              </div>
            </>
          )}
        </form>
      )}
      {(error || loadError) && (
        <p className={styles.error} role="alert">
          {error || loadError}
        </p>
      )}
      <p aria-live="polite" className={styles.status}>
        {status}
      </p>
    </div>
  );
}
